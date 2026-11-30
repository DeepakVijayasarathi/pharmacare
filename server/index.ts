import "dotenv/config";
import cors from "cors";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import express from "express";
import { resolve } from "node:path";
import { prisma } from "./db.js";
import { getDashboardData } from "./dashboard.js";
import { medicineErrorHandler, medicinesRouter } from "./medicines.js";
import { authErrorHandler, authRouter, requireAuth } from "./auth.js";
import { operationsErrorHandler, operationsRouter } from "./operations.js";

export const app = express();
if (process.env.NODE_ENV === "production") {
  app.set("trust proxy", 1);
}
app.use(
  cors({
    origin: process.env.CLIENT_URL ?? "http://localhost:5173",
    credentials: true,
  }),
);
app.use(
  helmet({
    contentSecurityPolicy:
      process.env.NODE_ENV === "production" ? undefined : false,
  }),
);
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());
app.use((req, res, next) => {
  if (["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) {
    const origin = req.get("origin");
    const allowed = process.env.CLIENT_URL ?? "http://localhost:5173";
    if (origin && origin !== allowed)
      return res.status(403).json({ error: "Invalid request origin" });
  }
  next();
});

app.get("/api/health", (_req, res) => res.json({ status: "ok" }));
app.use("/api/auth", authRouter);
app.use("/api/auth", authErrorHandler);
app.use("/api", requireAuth);

app.get("/api/dashboard", async (_req, res, next) => {
  try {
    res.json(await getDashboardData(prisma));
  } catch (error) {
    next(error);
  }
});

app.use("/api/medicines", medicinesRouter);
app.use("/api/medicines", medicineErrorHandler);
app.use("/api", operationsRouter);
app.use("/api", operationsErrorHandler);

if (process.env.NODE_ENV === "production") {
  const distPath = resolve(process.cwd(), "dist");
  app.use(
    express.static(distPath, {
      maxAge: "1y",
      immutable: true,
      etag: true,
      setHeaders: (res, filePath) => {
        if (filePath.endsWith("index.html")) {
          res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
        }
      },
    }),
  );
  app.get(/^(?!\/api(?:\/|$)).*/, (_req, res) => {
    res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
    res.sendFile(resolve(distPath, "index.html"));
  });
}

app.use((_req, res) => res.status(404).json({ error: "Resource not found" }));
app.use(
  (
    error: unknown,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction,
  ) => {
    console.error(error);
    res.status(500).json({ error: "An unexpected error occurred" });
  },
);

const port = Number(process.env.PORT ?? 4000);
if (process.env.NODE_ENV !== "test") {
  app.listen(port, () =>
    console.log(`PharmaCare API listening on http://localhost:${port}`),
  );
}
