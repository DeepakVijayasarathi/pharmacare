import { Prisma } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from './db.js';
import { requireRole } from './auth.js';

const medicineInput = z.object({
  name: z.string().trim().min(2).max(120),
  genericName: z.string().trim().max(120).optional().nullable(),
  sku: z.string().trim().min(2).max(40).transform((value) => value.toUpperCase()),
  barcode: z.string().trim().max(50).optional().nullable(),
  manufacturer: z.string().trim().min(2).max(120),
  category: z.string().trim().min(2).max(80),
  strength: z.string().trim().max(50).optional().nullable(),
  dosageForm: z.string().trim().max(50).optional().nullable(),
  description: z.string().trim().max(1000).optional().nullable(),
  lowStockLevel: z.coerce.number().int().min(0).max(100000),
  taxRate: z.coerce.number().min(0).max(100),
  hsnCode: z.string().trim().max(12).optional().nullable(),
  drugSchedule: z.enum(['OTC', 'H', 'H1', 'X']).default('OTC'),
  unit: z.string().trim().min(1).max(20).default('STRIP'),
  prescriptionRequired: z.boolean().default(false),
  active: z.boolean().default(true),
});

function serializeMedicine(medicine: any) {
  const stock = medicine.batches.reduce((total: number, batch: { quantity: number }) => total + batch.quantity, 0);
  const nextExpiry = medicine.batches
    .filter((batch: { quantity: number }) => batch.quantity > 0)
    .sort((a: { expiryDate: Date }, b: { expiryDate: Date }) => a.expiryDate.getTime() - b.expiryDate.getTime())[0];
  return {
    ...medicine,
    taxRate: Number(medicine.taxRate),
    stock,
    batchCount: medicine.batches.length,
    nextExpiry: nextExpiry?.expiryDate.toISOString() ?? null,
    batches: medicine.batches.map((batch: any) => ({
      ...batch,
      purchasePrice: Number(batch.purchasePrice),
      sellingPrice: Number(batch.sellingPrice),
      expiryDate: batch.expiryDate.toISOString(),
    })),
  };
}

export const medicinesRouter = Router();

medicinesRouter.get('/categories', async (_req, res, next) => {
  try {
    res.json(await prisma.category.findMany({ orderBy: { name: 'asc' } }));
  } catch (error) { next(error); }
});

medicinesRouter.get('/', async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(5, Number(req.query.limit) || 10));
    const search = String(req.query.search ?? '').trim();
    const status = String(req.query.status ?? 'all');
    const where: Prisma.MedicineWhereInput = {
      ...(search ? { OR: [
        { name: { contains: search, mode: 'insensitive' } },
        { genericName: { contains: search, mode: 'insensitive' } },
        { sku: { contains: search, mode: 'insensitive' } },
        { barcode: { contains: search, mode: 'insensitive' } },
        { manufacturer: { contains: search, mode: 'insensitive' } },
      ] } : {}),
      ...(status === 'active' ? { active: true } : status === 'inactive' ? { active: false } : {}),
    };
    const [items, total] = await prisma.$transaction([
      prisma.medicine.findMany({
        where, include: { category: true, batches: { orderBy: { expiryDate: 'asc' } } },
        orderBy: { updatedAt: 'desc' }, skip: (page - 1) * limit, take: limit,
      }),
      prisma.medicine.count({ where }),
    ]);
    res.json({ items: items.map(serializeMedicine), pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
  } catch (error) { next(error); }
});

medicinesRouter.post('/', async (req, res, next) => {
  try {
    const input = medicineInput.parse(req.body);
    const medicine = await prisma.$transaction(async (tx) => {
      const category = await tx.category.upsert({ where: { name: input.category }, update: {}, create: { name: input.category } });
      const created = await tx.medicine.create({ data: { ...input, genericName: input.genericName || null, barcode: input.barcode || null, strength: input.strength || null, dosageForm: input.dosageForm || null, description: input.description || null, category: undefined, categoryId: category.id } });
      await tx.auditLog.create({ data: { action: 'CREATE', entityType: 'Medicine', entityId: created.id, after: JSON.parse(JSON.stringify(created)) } });
      return tx.medicine.findUniqueOrThrow({ where: { id: created.id }, include: { category: true, batches: true } });
    });
    res.status(201).json(serializeMedicine(medicine));
  } catch (error) { next(error); }
});

medicinesRouter.put('/:id', async (req, res, next) => {
  try {
    const input = medicineInput.parse(req.body);
    const medicine = await prisma.$transaction(async (tx) => {
      const before = await tx.medicine.findUniqueOrThrow({ where: { id: req.params.id } });
      const category = await tx.category.upsert({ where: { name: input.category }, update: {}, create: { name: input.category } });
      const updated = await tx.medicine.update({ where: { id: req.params.id }, data: { ...input, genericName: input.genericName || null, barcode: input.barcode || null, strength: input.strength || null, dosageForm: input.dosageForm || null, description: input.description || null, category: undefined, categoryId: category.id } });
      await tx.auditLog.create({ data: { action: 'UPDATE', entityType: 'Medicine', entityId: updated.id, before: JSON.parse(JSON.stringify(before)), after: JSON.parse(JSON.stringify(updated)) } });
      return tx.medicine.findUniqueOrThrow({ where: { id: updated.id }, include: { category: true, batches: true } });
    });
    res.json(serializeMedicine(medicine));
  } catch (error) { next(error); }
});

medicinesRouter.delete('/:id', requireRole('SUPERADMIN', 'ADMIN'), async (req, res, next) => {
  try {
    const medicineId = String(req.params.id);
    await prisma.$transaction(async (tx) => {
      const medicine = await tx.medicine.findUniqueOrThrow({ where: { id: medicineId }, include: { batches: true } });
      if (medicine.batches.some((batch) => batch.quantity > 0)) throw new Error('MEDICINE_HAS_STOCK');
      await tx.medicine.update({ where: { id: medicine.id }, data: { active: false } });
      await tx.auditLog.create({ data: { action: 'DEACTIVATE', entityType: 'Medicine', entityId: medicine.id } });
    });
    res.status(204).send();
  } catch (error) { next(error); }
});

export function medicineErrorHandler(error: unknown, _req: any, res: any, next: any) {
  if (error instanceof z.ZodError) return res.status(422).json({ error: 'Validation failed', fields: error.flatten().fieldErrors });
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return res.status(409).json({ error: 'SKU or barcode already exists' });
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') return res.status(404).json({ error: 'Medicine not found' });
  if (error instanceof Error && error.message === 'MEDICINE_HAS_STOCK') return res.status(409).json({ error: 'Medicine with available stock cannot be deactivated' });
  next(error);
}
