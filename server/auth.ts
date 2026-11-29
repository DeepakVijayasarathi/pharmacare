import { createHash, randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { Role } from '@prisma/client';
import { Router, type NextFunction, type Request, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { prisma } from './db.js';

const SESSION_COOKIE = 'pharmacare_session';
const DUMMY_HASH = '$2b$12$TtZO2u8hGCfzZ4yAOTqfk.DjOlPMb0gJHP1rTCmWgbYhTRmGVHPyW';

export interface SessionUser { id: string; name: string; email: string; role: Role }
export interface AuthenticatedRequest extends Request { user?: SessionUser; sessionId?: string }

const credentials = z.object({ email: z.email().trim().toLowerCase(), password: z.string().min(8).max(128), remember: z.boolean().optional().default(true) });
const setupInput = credentials.extend({ name: z.string().trim().min(2).max(80), password: z.string().min(8).max(128).regex(/[A-Z]/, 'Add an uppercase letter').regex(/\d/, 'Add a number') });
const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 8, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many login attempts. Try again in 15 minutes.' } });

function hashToken(token: string) { return createHash('sha256').update(token).digest('hex'); }
function cookieOptions(days: number) { return { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict' as const, maxAge: days * 86400000, path: '/' }; }
function publicUser(user: SessionUser) { return { id: user.id, name: user.name, email: user.email, role: user.role }; }

async function startSession(user: SessionUser, res: Response, days = 7) {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + days * 86400000);
  await prisma.$transaction([
    prisma.refreshToken.deleteMany({ where: { OR: [{ expiresAt: { lt: new Date() } }, { userId: user.id, revokedAt: { not: null } }] } }),
    prisma.refreshToken.create({ data: { tokenHash: hashToken(token), userId: user.id, expiresAt } }),
  ]);
  res.cookie(SESSION_COOKIE, token, cookieOptions(days));
}

export const authRouter = Router();

authRouter.get('/status', async (_req, res, next) => {
  try { res.json({ needsSetup: await prisma.user.count() === 0 }); } catch (error) { next(error); }
});

authRouter.post('/setup', loginLimiter, async (req, res, next) => {
  try {
    const input = setupInput.parse(req.body);
    const user = await prisma.$transaction(async (tx) => {
      if (await tx.user.count() > 0) throw new Error('SETUP_COMPLETE');
      const created = await tx.user.create({ data: { name: input.name, email: input.email, passwordHash: await bcrypt.hash(input.password, 12), role: 'SUPERADMIN' } });
      await tx.auditLog.create({ data: { userId: created.id, action: 'INITIAL_ADMIN_SETUP', entityType: 'User', entityId: created.id, ipAddress: req.ip } });
      return created;
    });
    await startSession(user, res); res.status(201).json({ user: publicUser(user) });
  } catch (error) { next(error); }
});

authRouter.post('/login', loginLimiter, async (req, res, next) => {
  try {
    const input = credentials.parse(req.body);
    const user = await prisma.user.findUnique({ where: { email: input.email } });
    const valid = await bcrypt.compare(input.password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !valid || !user.active) return res.status(401).json({ error: 'Email or password is incorrect' });
    await startSession(user, res, input.remember ? 30 : 1);
    await prisma.auditLog.create({ data: { userId: user.id, action: 'LOGIN', entityType: 'User', entityId: user.id, ipAddress: req.ip } });
    res.json({ user: publicUser(user) });
  } catch (error) { next(error); }
});

export async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const token = req.cookies?.[SESSION_COOKIE];
    if (!token) return res.status(401).json({ error: 'Authentication required' });
    const session = await prisma.refreshToken.findUnique({ where: { tokenHash: hashToken(token) }, include: { user: true } });
    if (!session || session.revokedAt || session.expiresAt <= new Date() || !session.user.active) {
      res.clearCookie(SESSION_COOKIE, { path: '/' }); return res.status(401).json({ error: 'Session expired' });
    }
    req.user = publicUser(session.user); req.sessionId = session.id; next();
  } catch (error) { next(error); }
}

export function requireRole(...roles: Role[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => req.user && roles.includes(req.user.role) ? next() : res.status(403).json({ error: 'You do not have permission for this action' });
}

authRouter.get('/me', requireAuth, (req: AuthenticatedRequest, res) => res.json({ user: req.user }));
authRouter.post('/logout', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try { if (req.sessionId) await prisma.refreshToken.update({ where: { id: req.sessionId }, data: { revokedAt: new Date() } }); res.clearCookie(SESSION_COOKIE, { path: '/' }); res.status(204).send(); } catch (error) { next(error); }
});
authRouter.post('/change-password', requireAuth, async (req: AuthenticatedRequest, res, next) => { try { const input = z.object({ currentPassword: z.string().min(8), newPassword: z.string().min(10).regex(/[A-Z]/).regex(/[a-z]/).regex(/\d/).regex(/[^A-Za-z0-9]/) }).parse(req.body); const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.id } }); if (!await bcrypt.compare(input.currentPassword, user.passwordHash)) return res.status(401).json({ error: 'Current password is incorrect' }); const passwordHash = await bcrypt.hash(input.newPassword, 12); await prisma.$transaction([prisma.user.update({ where: { id: user.id }, data: { passwordHash } }), prisma.refreshToken.updateMany({ where: { userId: user.id, id: { not: req.sessionId } }, data: { revokedAt: new Date() } }), prisma.auditLog.create({ data: { userId: user.id, action: 'PASSWORD_CHANGED', entityType: 'User', entityId: user.id, ipAddress: req.ip } })]); res.status(204).send(); } catch (error) { next(error); } });

export function authErrorHandler(error: unknown, _req: Request, res: Response, next: NextFunction) {
  if (error instanceof z.ZodError) return res.status(422).json({ error: 'Please check the highlighted login details', fields: error.flatten().fieldErrors });
  if (error instanceof Error && error.message === 'SETUP_COMPLETE') return res.status(409).json({ error: 'Initial administrator setup is already complete' });
  next(error);
}
