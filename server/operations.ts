import bcrypt from "bcryptjs";
import { readdir, stat } from "node:fs/promises";
import { resolve } from "node:path";
import { Prisma } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "./db.js";
import { requireRole, type AuthenticatedRequest } from "./auth.js";
import {
  calculateInvoice,
  calculateRefund,
  validatePaymentAllocation,
} from "./finance.js";

export const operationsRouter = Router();
const money = z.coerce.number().min(0).max(100000000);

operationsRouter.get("/inventory", async (req, res, next) => {
  try {
    const search = String(req.query.search ?? "");
    const now = new Date();
    const batches = await prisma.medicineBatch.findMany({
      where: {
        medicine: {
          active: true,
          ...(search
            ? {
                OR: [
                  { name: { contains: search, mode: "insensitive" } },
                  { sku: { contains: search, mode: "insensitive" } },
                  { barcode: { contains: search, mode: "insensitive" } },
                ],
              }
            : {}),
        },
      },
      include: { medicine: { include: { category: true } } },
      orderBy: [{ expiryDate: "asc" }, { medicine: { name: "asc" } }],
    });
    const stockByMedicine = batches.reduce(
      (totals, batch) =>
        totals.set(
          batch.medicineId,
          (totals.get(batch.medicineId) ?? 0) + batch.quantity,
        ),
      new Map<string, number>(),
    );
    res.json(
      batches.map((b) => ({
        id: b.id,
        medicineId: b.medicineId,
        name: b.medicine.name,
        sku: b.medicine.sku,
        category: b.medicine.category.name,
        batchNumber: b.batchNumber,
        quantity: b.quantity,
        purchasePrice: Number(b.purchasePrice),
        sellingPrice: Number(b.sellingPrice),
        expiryDate: b.expiryDate,
        status:
          b.expiryDate < now
            ? "EXPIRED"
            : (stockByMedicine.get(b.medicineId) ?? 0) <=
                b.medicine.lowStockLevel
              ? "LOW"
              : "OK",
      })),
    );
  } catch (e) {
    next(e);
  }
});
operationsRouter.post(
  "/inventory/:batchId/adjust",
  requireRole("SUPERADMIN", "ADMIN"),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const input = z
        .object({
          quantity: z.coerce
            .number()
            .int()
            .refine((value) => value !== 0),
          reason: z.string().min(3).max(300),
        })
        .parse(req.body);
      const result = await prisma.$transaction(async (tx) => {
        const batch = await tx.medicineBatch.findUniqueOrThrow({
          where: { id: String(req.params.batchId) },
        });
        const nextQuantity = batch.quantity + input.quantity;
        if (nextQuantity < 0) throw new Error("NEGATIVE_STOCK");
        const updated = await tx.medicineBatch.update({
          where: { id: batch.id },
          data: { quantity: nextQuantity },
        });
        await tx.stockMovement.create({
          data: {
            batchId: batch.id,
            userId: req.user!.id,
            type: input.quantity > 0 ? "ADJUSTMENT_IN" : "ADJUSTMENT_OUT",
            quantity: input.quantity,
            balanceAfter: nextQuantity,
            notes: input.reason,
          },
        });
        await tx.auditLog.create({
          data: {
            userId: req.user!.id,
            action: "STOCK_ADJUSTMENT",
            entityType: "MedicineBatch",
            entityId: batch.id,
            before: { quantity: batch.quantity },
            after: { quantity: nextQuantity, reason: input.reason },
          },
        });
        return updated;
      });
      res.json(result);
    } catch (e) {
      next(e);
    }
  },
);

operationsRouter.get("/suppliers", async (_req, res, next) => {
  try {
    res.json(
      await prisma.supplier.findMany({
        include: { _count: { select: { purchases: true } } },
        orderBy: { name: "asc" },
      }),
    );
  } catch (e) {
    next(e);
  }
});
operationsRouter.post(
  "/suppliers",
  requireRole("SUPERADMIN", "ADMIN"),
  async (req, res, next) => {
    try {
      const input = z
        .object({
          name: z.string().min(2),
          contactPerson: z.string().optional(),
          phone: z.string().min(7),
          email: z.email().optional().or(z.literal("")),
          address: z.string().optional(),
          taxNumber: z.string().optional(),
        })
        .parse(req.body);
      res.status(201).json(
        await prisma.supplier.create({
          data: { ...input, email: input.email || null },
        }),
      );
    } catch (e) {
      next(e);
    }
  },
);

operationsRouter.get("/catalog/options", async (_req, res, next) => {
  try {
    res.json(
      await prisma.medicine.findMany({
        where: { active: true },
        select: { id: true, name: true, sku: true, strength: true },
        orderBy: { name: "asc" },
      }),
    );
  } catch (e) {
    next(e);
  }
});

const purchaseInput = z.object({
  supplierId: z.uuid(),
  referenceNumber: z.string().min(2),
  tax: money.default(0),
  items: z
    .array(
      z.object({
        medicineId: z.uuid(),
        batchNumber: z
          .string()
          .trim()
          .min(1)
          .max(80)
          .transform((value) => value.toUpperCase()),
        expiryDate: z.coerce.date(),
        quantity: z.coerce.number().int().positive(),
        purchasePrice: money,
        sellingPrice: money,
      }),
    )
    .min(1),
});
operationsRouter.post(
  "/purchases",
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const input = purchaseInput.parse(req.body);
      const identities = input.items.map(
        (item) => `${item.medicineId}:${item.batchNumber.trim().toUpperCase()}`,
      );
      if (new Set(identities).size !== identities.length)
        throw new Error("DUPLICATE_PURCHASE_LINE");
      if (input.items.some((item) => item.expiryDate <= new Date()))
        throw new Error("PURCHASE_EXPIRED_BATCH");
      const purchase = await prisma.$transaction(async (tx) => {
        const subtotal = input.items.reduce(
          (s, i) => s + i.purchasePrice * i.quantity,
          0,
        );
        const created = await tx.purchase.create({
          data: {
            referenceNumber: input.referenceNumber,
            supplierId: input.supplierId,
            userId: req.user!.id,
            subtotal,
            tax: input.tax,
            total: subtotal + input.tax,
          },
        });
        for (const item of input.items) {
          const existingBatch = await tx.medicineBatch.findUnique({
            where: {
              medicineId_batchNumber: {
                medicineId: item.medicineId,
                batchNumber: item.batchNumber,
              },
            },
          });
          if (
            existingBatch &&
            existingBatch.expiryDate.toISOString().slice(0, 10) !==
              item.expiryDate.toISOString().slice(0, 10)
          )
            throw new Error("BATCH_EXPIRY_MISMATCH");
          const batch = await tx.medicineBatch.upsert({
            where: {
              medicineId_batchNumber: {
                medicineId: item.medicineId,
                batchNumber: item.batchNumber,
              },
            },
            create: {
              medicineId: item.medicineId,
              batchNumber: item.batchNumber,
              expiryDate: item.expiryDate,
              quantity: item.quantity,
              purchasePrice: item.purchasePrice,
              sellingPrice: item.sellingPrice,
            },
            update: {
              quantity: { increment: item.quantity },
              purchasePrice: item.purchasePrice,
              sellingPrice: item.sellingPrice,
            },
          });
          await tx.purchaseItem.create({
            data: {
              purchaseId: created.id,
              medicineId: item.medicineId,
              batchId: batch.id,
              quantity: item.quantity,
              unitCost: item.purchasePrice,
              total: item.purchasePrice * item.quantity,
            },
          });
          await tx.stockMovement.create({
            data: {
              batchId: batch.id,
              userId: req.user!.id,
              type: "PURCHASE",
              quantity: item.quantity,
              balanceAfter: batch.quantity,
              referenceId: created.id,
            },
          });
        }
        await tx.auditLog.create({
          data: {
            userId: req.user!.id,
            action: "PURCHASE_RECEIVED",
            entityType: "Purchase",
            entityId: created.id,
            after: {
              referenceNumber: created.referenceNumber,
              total: Number(created.total),
              itemCount: input.items.length,
            },
          },
        });
        return created;
      });
      res.status(201).json(purchase);
    } catch (e) {
      next(e);
    }
  },
);
operationsRouter.get("/purchases", async (_req, res, next) => {
  try {
    res.json(
      await prisma.purchase.findMany({
        include: {
          supplier: true,
          user: { select: { name: true } },
          _count: { select: { items: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
    );
  } catch (e) {
    next(e);
  }
});

operationsRouter.get("/billing/search", async (req, res, next) => {
  try {
    const q = String(req.query.q ?? "");
    const now = new Date();
    const medicines = await prisma.medicine.findMany({
      where: {
        active: true,
        batches: { some: { quantity: { gt: 0 }, expiryDate: { gt: now } } },
        ...(q
          ? {
              OR: [
                { name: { contains: q, mode: "insensitive" } },
                { sku: { contains: q, mode: "insensitive" } },
                { barcode: q },
              ],
            }
          : {}),
      },
      include: {
        batches: {
          where: { quantity: { gt: 0 }, expiryDate: { gt: now } },
          orderBy: { expiryDate: "asc" },
        },
      },
      take: 20,
    });
    res.json(
      medicines.map((m) => ({
        id: m.id,
        name: m.name,
        strength: m.strength,
        sku: m.sku,
        hsnCode: m.hsnCode,
        drugSchedule: m.drugSchedule,
        taxRate: Number(m.taxRate),
        prescriptionRequired: m.prescriptionRequired,
        stock: m.batches.reduce((s, b) => s + b.quantity, 0),
        price: Number(m.batches[0].sellingPrice),
        priceTiers: m.batches.map((batch) => ({
          quantity: batch.quantity,
          price: Number(batch.sellingPrice),
        })),
      })),
    );
  } catch (e) {
    next(e);
  }
});
operationsRouter.get("/customers", async (req, res, next) => {
  try {
    const search = String(req.query.search ?? "").trim();
    const customers = await prisma.customer.findMany({
      where: {
        active: true,
        ...(search
          ? {
              OR: [
                { name: { contains: search, mode: "insensitive" } },
                { phone: { contains: search } },
              ],
            }
          : {}),
      },
      include: { ledger: { orderBy: { createdAt: "desc" }, take: 1 } },
      orderBy: { name: "asc" },
      take: 30,
    });
    res.json(
      customers.map(({ ledger, ...customer }) => ({
        ...customer,
        creditLimit: Number(customer.creditLimit),
        balance: ledger.length ? Number(ledger[0].balanceAfter) : 0,
      })),
    );
  } catch (error) {
    next(error);
  }
});
operationsRouter.post("/customers", async (req, res, next) => {
  try {
    const input = z
      .object({
        name: z.string().trim().min(2).max(100),
        phone: z.string().trim().min(7).max(20),
        email: z.email().optional().or(z.literal("")),
        address: z.string().trim().max(300).optional(),
        gstin: z.string().trim().toUpperCase().max(15).optional(),
        creditLimit: money.default(0),
      })
      .parse(req.body);
    const customer = await prisma.customer.create({
      data: { ...input, email: input.email || null },
    });
    res.status(201).json({ ...customer, creditLimit: Number(customer.creditLimit), balance: 0 });
  } catch (error) {
    next(error);
  }
});
operationsRouter.get("/customers/:id/ledger", async (req, res, next) => {
  try {
    const customer = await prisma.customer.findUniqueOrThrow({
      where: { id: String(req.params.id) },
      include: {
        ledger: { include: { sale: { select: { invoiceNumber: true } } }, orderBy: { createdAt: "desc" }, take: 200 },
      },
    });
    res.json(customer);
  } catch (error) {
    next(error);
  }
});
operationsRouter.post("/customers/:id/payments", async (req: AuthenticatedRequest, res, next) => {
  try {
    const input = z
      .object({
        amount: money.refine((value) => value > 0),
        method: z.enum(["CASH", "CARD", "UPI"]),
        reference: z.string().trim().max(100).optional(),
        notes: z.string().trim().max(300).optional(),
      })
      .parse(req.body);
    const entry = await prisma.$transaction(
      async (tx) => {
        const customerId = String(req.params.id);
        await tx.customer.findUniqueOrThrow({ where: { id: customerId } });
        const latest = await tx.customerLedgerEntry.findFirst({
          where: { customerId },
          orderBy: { createdAt: "desc" },
        });
        const balance = Number(latest?.balanceAfter ?? 0);
        if (input.amount > balance + 0.01)
          throw new Error("PAYMENT_EXCEEDS_BALANCE");
        const created = await tx.customerLedgerEntry.create({
          data: {
            customerId,
            type: "PAYMENT",
            amount: -input.amount,
            balanceAfter: Math.max(0, balance - input.amount),
            reference: input.reference,
            notes: input.notes || `${input.method} receipt`,
          },
        });
        await tx.auditLog.create({
          data: {
            userId: req.user!.id,
            action: "CUSTOMER_PAYMENT",
            entityType: "Customer",
            entityId: customerId,
            after: { ...input, balanceAfter: Number(created.balanceAfter) },
          },
        });
        return created;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
    res.status(201).json(entry);
  } catch (error) {
    next(error);
  }
});
const prescriptionInput = z.object({
  patientName: z.string().min(2),
  patientAddress: z.string().min(5),
  prescriberName: z.string().min(2),
  prescriberAddress: z.string().min(5),
  prescriptionNumber: z.string().max(80).optional(),
});
const saleInput = z.object({
  customerId: z.uuid().optional(),
  customerName: z.string().max(100).optional(),
  customerAddress: z.string().max(300).optional(),
  customerGstin: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/)
    .optional()
    .or(z.literal("")),
  placeOfSupply: z.string().max(80).optional(),
  prescription: prescriptionInput.optional(),
  discount: money.default(0),
  paymentMethod: z.enum(["CASH", "CARD", "UPI", "CREDIT"]).optional(),
  payments: z
    .array(
      z.object({
        method: z.enum(["CASH", "CARD", "UPI", "CREDIT"]),
        amount: money.refine((value) => value > 0),
        reference: z.string().trim().max(100).optional(),
      }),
    )
    .min(1)
    .max(4)
    .optional(),
  items: z
    .array(
      z.object({
        medicineId: z.uuid(),
        quantity: z.coerce.number().int().positive(),
      }),
    )
    .min(1),
}).refine((value) => value.paymentMethod || value.payments?.length, { message: "Payment is required", path: ["payments"] });
operationsRouter.post(
  "/sales",
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const input = saleInput.parse(req.body);
      const sale = await prisma.$transaction(
        async (tx) => {
          const now = new Date();
          const allocated: {
            medicineId: string;
            batchId: string;
            quantity: number;
            unitPrice: number;
            cost: number;
            taxRate: number;
            schedule: string;
            hsnCode: string | null;
            unit: string;
          }[] = [];
          const consolidated = new Map<string, number>();
          for (const line of input.items)
            consolidated.set(
              line.medicineId,
              (consolidated.get(line.medicineId) ?? 0) + line.quantity,
            );
          for (const [medicineId, quantity] of consolidated) {
            const med = await tx.medicine.findUniqueOrThrow({
              where: { id: medicineId },
              include: {
                batches: {
                  where: { quantity: { gt: 0 }, expiryDate: { gt: now } },
                  orderBy: { expiryDate: "asc" },
                },
              },
            });
            let remaining = quantity;
            for (const batch of med.batches) {
              if (!remaining) break;
              const take = Math.min(remaining, batch.quantity);
              allocated.push({
                medicineId: med.id,
                batchId: batch.id,
                quantity: take,
                unitPrice: Number(batch.sellingPrice),
                cost: Number(batch.purchasePrice),
                taxRate: Number(med.taxRate),
                schedule: med.drugSchedule,
                hsnCode: med.hsnCode,
                unit: med.unit,
              });
              remaining -= take;
            }
            if (remaining) throw new Error(`INSUFFICIENT:${med.name}`);
          }
          const scheduled = allocated.some((i) => i.schedule !== "OTC");
          const h1 = allocated.some(
            (i) => i.schedule === "H1" || i.schedule === "X",
          );
          if (scheduled && !input.prescription)
            throw new Error("PRESCRIPTION_REQUIRED");
          const { subtotal, tax, total } = calculateInvoice(
            allocated.map((item) => ({
              amount: item.unitPrice * item.quantity,
              taxRate: item.taxRate,
            })),
            input.discount,
          );
          const payments = input.payments ?? [
            { method: input.paymentMethod!, amount: total, reference: undefined },
          ];
          const paymentAllocation = validatePaymentAllocation(total, payments);
          let customerBalance = 0;
          let customerCreditLimit = 0;
          if (input.customerId) {
            const [customer, latestLedger] = await Promise.all([
              tx.customer.findUniqueOrThrow({ where: { id: input.customerId } }),
              tx.customerLedgerEntry.findFirst({
                where: { customerId: input.customerId },
                orderBy: { createdAt: "desc" },
              }),
            ]);
            if (!customer.active) throw new Error("CUSTOMER_INACTIVE");
            customerBalance = Number(latestLedger?.balanceAfter ?? 0);
            customerCreditLimit = Number(customer.creditLimit);
          }
          if (paymentAllocation.credit > 0 && !input.customerId)
            throw new Error("CREDIT_CUSTOMER_REQUIRED");
          if (
            paymentAllocation.credit > 0 &&
            customerBalance + paymentAllocation.credit > customerCreditLimit + 0.01
          )
            throw new Error("CUSTOMER_CREDIT_LIMIT");
          const indiaNow = new Date(
            now.toLocaleString("en-US", { timeZone: "Asia/Kolkata" }),
          );
          const year =
            indiaNow.getMonth() >= 3
              ? indiaNow.getFullYear()
              : indiaNow.getFullYear() - 1;
          const fy = `${String(year).slice(-2)}-${String(year + 1).slice(-2)}`;
          const profile = await tx.shopProfile.findUnique({
            where: { id: "default" },
          });
          if (!profile) throw new Error("SHOP_PROFILE_REQUIRED");
          const counter = await tx.invoiceCounter.upsert({
            where: { financialYear: fy },
            create: { financialYear: fy, lastNumber: 1 },
            update: { lastNumber: { increment: 1 } },
          });
          const invoiceNumber = `${profile.invoicePrefix.slice(0, 3)}/${fy}/${String(counter.lastNumber).padStart(6, "0")}`;
          const interstate = Boolean(
            input.placeOfSupply &&
            profile &&
            input.placeOfSupply.toLowerCase() !== profile.state.toLowerCase(),
          );
          const cgst = interstate ? 0 : tax / 2;
          const sgst = interstate ? 0 : tax / 2;
          const igst = interstate ? tax : 0;
          const created = await tx.sale.create({
            data: {
              invoiceNumber,
              userId: req.user!.id,
              customerId: input.customerId,
              customerName:
                input.customerName || input.prescription?.patientName || null,
              customerAddress:
                input.customerAddress ||
                input.prescription?.patientAddress ||
                null,
              customerGstin: input.customerGstin || null,
              placeOfSupply: input.placeOfSupply || profile?.state || null,
              subtotal,
              tax,
              cgst,
              sgst,
              igst,
              discount: input.discount,
              total,
              paymentMethod: paymentAllocation.method,
            },
          });
          await tx.salePayment.createMany({
            data: payments.map((payment) => ({
              saleId: created.id,
              method: payment.method,
              amount: payment.amount,
              reference: payment.reference || null,
            })),
          });
          if (paymentAllocation.credit > 0 && input.customerId) {
            await tx.customerLedgerEntry.create({
              data: {
                customerId: input.customerId,
                saleId: created.id,
                type: "CREDIT_SALE",
                amount: paymentAllocation.credit,
                balanceAfter: customerBalance + paymentAllocation.credit,
                reference: invoiceNumber,
              },
            });
          }
          if (input.prescription) {
            const retainUntil = new Date(now);
            retainUntil.setFullYear(retainUntil.getFullYear() + (h1 ? 3 : 1));
            await tx.prescriptionRecord.create({
              data: { saleId: created.id, ...input.prescription, retainUntil },
            });
          }
          for (const item of allocated) {
            const changed = await tx.medicineBatch.updateMany({
              where: {
                id: item.batchId,
                quantity: { gte: item.quantity },
                expiryDate: { gt: now },
              },
              data: { quantity: { decrement: item.quantity } },
            });
            if (changed.count !== 1) throw new Error("STOCK_CHANGED");
            const batch = await tx.medicineBatch.findUniqueOrThrow({
              where: { id: item.batchId },
            });
            await tx.saleItem.create({
              data: {
                saleId: created.id,
                medicineId: item.medicineId,
                batchId: item.batchId,
                quantity: item.quantity,
                unitPrice: item.unitPrice,
                purchaseCost: item.cost,
                total: item.unitPrice * item.quantity,
                taxRate: item.taxRate,
                hsnCode: item.hsnCode,
                unit: item.unit,
              },
            });
            await tx.stockMovement.create({
              data: {
                batchId: item.batchId,
                userId: req.user!.id,
                type: "SALE",
                quantity: -item.quantity,
                balanceAfter: batch.quantity,
                referenceId: created.id,
              },
            });
          }
          await tx.auditLog.create({
            data: {
              userId: req.user!.id,
              action: "SALE_COMPLETED",
              entityType: "Sale",
              entityId: created.id,
              after: {
                invoiceNumber: created.invoiceNumber,
                total: Number(created.total),
                itemCount: allocated.length,
              },
            },
          });
          return created;
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
      res.status(201).json(sale);
    } catch (e) {
      next(e);
    }
  },
);
operationsRouter.get("/sales", async (_req, res, next) => {
  try {
    res.json(
      await prisma.sale.findMany({
        include: {
          user: { select: { name: true } },
          items: {
            include: {
              medicine: { select: { name: true } },
              batch: { select: { batchNumber: true } },
            },
          },
          payments: true,
          customer: true,
        },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
    );
  } catch (e) {
    next(e);
  }
});
operationsRouter.get("/sales/:id/invoice", async (req, res, next) => {
  try {
    const [sale, profile] = await Promise.all([
      prisma.sale.findUniqueOrThrow({
        where: { id: String(req.params.id) },
        include: {
          user: { select: { name: true } },
          prescription: true,
          payments: true,
          customer: true,
          returns: { include: { items: true }, orderBy: { createdAt: "desc" } },
          items: {
            include: {
              returnItems: true,
              medicine: { select: { name: true, strength: true } },
              batch: { select: { batchNumber: true, expiryDate: true } },
            },
          },
        },
      }),
      prisma.shopProfile.findUnique({ where: { id: "default" } }),
    ]);
    res.json({ sale, profile });
  } catch (e) {
    next(e);
  }
});

const returnInput = z.object({
  reason: z.string().min(3).max(300),
  restock: z.boolean().default(false),
  items: z
    .array(
      z.object({
        saleItemId: z.uuid(),
        quantity: z.coerce.number().int().positive(),
      }),
    )
    .min(1),
});
operationsRouter.post(
  "/sales/:id/returns",
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const input = returnInput.parse(req.body);
      const result = await prisma.$transaction(
        async (tx) => {
          const now = new Date();
          const sale = await tx.sale.findUniqueOrThrow({
            where: { id: String(req.params.id) },
            include: { items: { include: { returnItems: true, batch: true } } },
          });
          if (sale.status === "CANCELLED")
            throw new Error("RETURN_ITEM_INVALID");
          let subtotal = 0;
          let tax = 0;
          const prepared: {
            item: (typeof sale.items)[number];
            quantity: number;
            amount: number;
          }[] = [];
          const requested = new Map<string, number>();
          for (const line of input.items)
            requested.set(
              line.saleItemId,
              (requested.get(line.saleItemId) ?? 0) + line.quantity,
            );
          for (const [saleItemId, quantity] of requested) {
            const item = sale.items.find((entry) => entry.id === saleItemId);
            if (!item) throw new Error("RETURN_ITEM_INVALID");
            const returned = item.returnItems.reduce(
              (sum, entry) => sum + entry.quantity,
              0,
            );
            if (returned + quantity > item.quantity)
              throw new Error("RETURN_QUANTITY_INVALID");
            const refund = calculateRefund(
              Number(item.unitPrice),
              quantity,
              Number(item.taxRate),
              Number(sale.subtotal),
              Number(sale.discount),
            );
            const amount = refund.amount;
            subtotal += amount;
            tax += refund.tax;
            prepared.push({ item, quantity, amount });
          }
          const indiaNow = new Date(
            now.toLocaleString("en-US", { timeZone: "Asia/Kolkata" }),
          );
          const year =
            indiaNow.getMonth() >= 3
              ? indiaNow.getFullYear()
              : indiaNow.getFullYear() - 1;
          const fy = `${String(year).slice(-2)}-${String(year + 1).slice(-2)}`;
          const counter = await tx.invoiceCounter.upsert({
            where: { financialYear: `CN:${fy}` },
            create: { financialYear: `CN:${fy}`, lastNumber: 1 },
            update: { lastNumber: { increment: 1 } },
          });
          const returnedSale = await tx.saleReturn.create({
            data: {
              creditNoteNumber: `CN/${fy}/${String(counter.lastNumber).padStart(6, "0")}`,
              saleId: sale.id,
              userId: req.user!.id,
              reason: input.reason,
              subtotal,
              tax,
              total: subtotal + tax,
            },
          });
          for (const line of prepared) {
            await tx.saleReturnItem.create({
              data: {
                returnId: returnedSale.id,
                saleItemId: line.item.id,
                quantity: line.quantity,
                amount: line.amount,
              },
            });
            if (input.restock) {
              if (line.item.batch.expiryDate <= now)
                throw new Error("EXPIRED_RETURN_RESTOCK");
              const batch = await tx.medicineBatch.update({
                where: { id: line.item.batchId },
                data: { quantity: { increment: line.quantity } },
              });
              await tx.stockMovement.create({
                data: {
                  batchId: batch.id,
                  userId: req.user!.id,
                  type: "RETURN_IN",
                  quantity: line.quantity,
                  balanceAfter: batch.quantity,
                  referenceId: returnedSale.id,
                  notes: input.reason,
                },
              });
            }
          }
          const allItems = await tx.saleItem.findMany({
            where: { saleId: sale.id },
            include: { returnItems: true },
          });
          const fullyReturned = allItems.every(
            (item) =>
              item.returnItems.reduce(
                (sum, entry) => sum + entry.quantity,
                0,
              ) >= item.quantity,
          );
          await tx.sale.update({
            where: { id: sale.id },
            data: { status: fullyReturned ? "RETURNED" : "PARTIALLY_RETURNED" },
          });
          await tx.auditLog.create({
            data: {
              userId: req.user!.id,
              action: "CREDIT_NOTE_CREATED",
              entityType: "SaleReturn",
              entityId: returnedSale.id,
              after: {
                creditNoteNumber: returnedSale.creditNoteNumber,
                total: Number(returnedSale.total),
                restocked: input.restock,
              },
            },
          });
          return returnedSale;
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
      res.status(201).json(result);
    } catch (e) {
      next(e);
    }
  },
);

operationsRouter.get("/reports/summary", async (req, res, next) => {
  try {
    const dateText = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
    const today = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
    }).format(new Date());
    const from = req.query.from
      ? dateText.parse(String(req.query.from))
      : today;
    const to = req.query.to ? dateText.parse(String(req.query.to)) : today;
    if (from > to)
      return res
        .status(422)
        .json({ error: "From date must not be after to date." });
    const range = {
      gte: new Date(`${from}T00:00:00+05:30`),
      lte: new Date(`${to}T23:59:59.999+05:30`),
    };
    const [sales, purchases, items, returns] = await Promise.all([
      prisma.sale.aggregate({
        where: { createdAt: range },
        _count: true,
        _sum: {
          total: true,
          subtotal: true,
          discount: true,
          tax: true,
          cgst: true,
          sgst: true,
          igst: true,
        },
      }),
      prisma.purchase.aggregate({
        where: { createdAt: range },
        _sum: { total: true },
      }),
      prisma.saleItem.findMany({
        where: { sale: { createdAt: range } },
        select: { purchaseCost: true, quantity: true },
      }),
      prisma.saleReturn.findMany({
        where: { createdAt: range },
        include: {
          sale: { select: { tax: true, cgst: true, sgst: true, igst: true } },
          items: { include: { saleItem: { select: { purchaseCost: true } } } },
        },
      }),
    ]);
    const refund = returns.reduce((sum, entry) => sum + Number(entry.total), 0);
    const refundSubtotal = returns.reduce(
      (sum, entry) => sum + Number(entry.subtotal),
      0,
    );
    const refundTax = returns.reduce(
      (sum, entry) => sum + Number(entry.tax),
      0,
    );
    const returnedCost = returns
      .flatMap((entry) => entry.items)
      .reduce(
        (sum, item) => sum + Number(item.saleItem.purchaseCost) * item.quantity,
        0,
      );
    const returnCgst = returns
      .filter((entry) => Number(entry.sale.cgst) > 0)
      .reduce((sum, entry) => sum + Number(entry.tax) / 2, 0);
    const returnSgst = returns
      .filter((entry) => Number(entry.sale.sgst) > 0)
      .reduce((sum, entry) => sum + Number(entry.tax) / 2, 0);
    const returnIgst = returns
      .filter((entry) => Number(entry.sale.igst) > 0)
      .reduce((sum, entry) => sum + Number(entry.tax), 0);
    const cost = items.reduce(
      (sum, item) => sum + Number(item.purchaseCost) * item.quantity,
      0,
    );
    const grossProfit =
      Number(sales._sum.subtotal ?? 0) -
      Number(sales._sum.discount ?? 0) -
      refundSubtotal -
      (cost - returnedCost);
    res.json({
      invoices: sales._count,
      returns: returns.length,
      revenue: Number(sales._sum.total ?? 0) - refund,
      refunds: refund,
      purchases: Number(purchases._sum.total ?? 0),
      estimatedProfit: grossProfit,
      tax: Number(sales._sum.tax ?? 0) - refundTax,
      cgst: Number(sales._sum.cgst ?? 0) - returnCgst,
      sgst: Number(sales._sum.sgst ?? 0) - returnSgst,
      igst: Number(sales._sum.igst ?? 0) - returnIgst,
    });
  } catch (e) {
    next(e);
  }
});

operationsRouter.get("/reports/analytics", async (req, res, next) => {
  try {
    const dateText = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
    const from = req.query.from ? dateText.parse(String(req.query.from)) : today;
    const to = req.query.to ? dateText.parse(String(req.query.to)) : today;
    if (from > to) return res.status(422).json({ error: "From date must not be after to date." });
    const range = { gte: new Date(`${from}T00:00:00+05:30`), lte: new Date(`${to}T23:59:59.999+05:30`) };
    const [items, cashiers] = await Promise.all([
      prisma.saleItem.groupBy({ by: ["medicineId"], where: { sale: { createdAt: range, status: { not: "CANCELLED" } } }, _sum: { quantity: true, total: true }, orderBy: { _sum: { total: "desc" } }, take: 10 }),
      prisma.sale.groupBy({ by: ["userId"], where: { createdAt: range, status: { not: "CANCELLED" } }, _count: true, _sum: { total: true }, orderBy: { _sum: { total: "desc" } } }),
    ]);
    const [medicines, users] = await Promise.all([
      prisma.medicine.findMany({ where: { id: { in: items.map((x) => x.medicineId) } }, select: { id: true, name: true, strength: true, sku: true } }),
      prisma.user.findMany({ where: { id: { in: cashiers.map((x) => x.userId) } }, select: { id: true, name: true } }),
    ]);
    res.json({
      products: items.map((x) => ({ ...medicines.find((m) => m.id === x.medicineId), quantity: x._sum.quantity ?? 0, revenue: Number(x._sum.total ?? 0) })),
      cashiers: cashiers.map((x) => ({ ...users.find((u) => u.id === x.userId), invoices: x._count, revenue: Number(x._sum.total ?? 0) })),
    });
  } catch (e) { next(e); }
});
operationsRouter.get(
  "/users",
  requireRole("SUPERADMIN", "ADMIN"),
  async (_req, res, next) => {
    try {
      res.json(
        await prisma.user.findMany({
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
            active: true,
            createdAt: true,
          },
          orderBy: [{ role: "asc" }, { name: "asc" }],
        }),
      );
    } catch (e) {
      next(e);
    }
  },
);
operationsRouter.get(
  "/audit-logs",
  requireRole("SUPERADMIN", "ADMIN"),
  async (req, res, next) => {
    try {
      const take = Math.min(200, Math.max(20, Number(req.query.limit) || 100));
      res.json(
        await prisma.auditLog.findMany({
          include: { user: { select: { name: true, email: true } } },
          orderBy: { createdAt: "desc" },
          take,
        }),
      );
    } catch (e) {
      next(e);
    }
  },
);
operationsRouter.get(
  "/system/readiness",
  requireRole("SUPERADMIN"),
  async (_req, res, next) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      const [profile, activeSuperAdmins, users] = await Promise.all([
        prisma.shopProfile.findUnique({ where: { id: "default" } }),
        prisma.user.count({ where: { role: "SUPERADMIN", active: true } }),
        prisma.user.count({ where: { active: true } }),
      ]);
      const configuration = {
        shopIdentity: Boolean(profile?.name && profile.address),
        state: Boolean(profile?.state && profile.stateCode),
        pharmacist: Boolean(
          profile?.registeredPharmacist && profile.pharmacistRegistration,
        ),
        drugLicence: Boolean(profile?.drugLicense20 || profile?.drugLicense21),
        gst: Boolean(profile?.gstin),
      };
      let backup: {
        file: string;
        createdAt: Date;
        size: number;
        ageHours: number;
      } | null = null;
      try {
        const backupDir = resolve(process.cwd(), "backups");
        const files = (await readdir(backupDir)).filter((file) =>
          file.endsWith(".dump"),
        );
        const entries = await Promise.all(
          files.map(async (file) => ({
            file,
            details: await stat(resolve(backupDir, file)),
          })),
        );
        const latest = entries.sort(
          (a, b) => b.details.mtimeMs - a.details.mtimeMs,
        )[0];
        if (latest)
          backup = {
            file: latest.file,
            createdAt: latest.details.mtime,
            size: latest.details.size,
            ageHours:
              Math.round((Date.now() - latest.details.mtimeMs) / 360000) / 10,
          };
      } catch {
        backup = null;
      }
      const backupFresh = Boolean(backup && backup.ageHours <= 24);
      const warnings = [
        !Object.values(configuration).every(Boolean) &&
          "Complete the compliance profile",
        activeSuperAdmins < 2 && "Add a second Super Admin for recovery",
        !backupFresh &&
          "Create or verify a database backup less than 24 hours old",
        (process.env.NODE_ENV ?? "development") !== "production" &&
          "Development mode is active; use HTTPS production mode for deployment",
      ].filter(Boolean);
      res.json({
        status:
          Object.values(configuration).every(Boolean) &&
          activeSuperAdmins > 0 &&
          backupFresh
            ? "ready"
            : "needs_configuration",
        database: "connected",
        configuration,
        activeSuperAdmins,
        activeUsers: users,
        environment: process.env.NODE_ENV ?? "development",
        backup,
        backupFresh,
        uptimeSeconds: Math.round(process.uptime()),
        warnings,
      });
    } catch (e) {
      next(e);
    }
  },
);
operationsRouter.post(
  "/users",
  requireRole("SUPERADMIN", "ADMIN"),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const input = z
        .object({
          name: z.string().min(2),
          email: z.email(),
          password: z.string().min(8),
          role: z.enum(["SUPERADMIN", "ADMIN", "PHARMACIST"]),
        })
        .parse(req.body);
      if (req.user?.role !== "SUPERADMIN" && input.role !== "PHARMACIST")
        return res
          .status(403)
          .json({ error: "Only a Super Admin can create administrators" });
      const { password, ...userData } = input;
      res.status(201).json(
        await prisma.user.create({
          data: {
            ...userData,
            passwordHash: await bcrypt.hash(password, 12),
          },
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
            active: true,
          },
        }),
      );
    } catch (e) {
      next(e);
    }
  },
);

operationsRouter.patch(
  "/users/:id/status",
  requireRole("SUPERADMIN", "ADMIN"),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const input = z.object({ active: z.boolean() }).parse(req.body);
      const target = await prisma.user.findUniqueOrThrow({
        where: { id: String(req.params.id) },
      });
      if (target.id === req.user!.id && !input.active)
        return res
          .status(409)
          .json({ error: "You cannot disable your own account." });
      if (req.user!.role !== "SUPERADMIN" && target.role !== "PHARMACIST")
        return res.status(403).json({
          error: "Only a Super Admin can manage administrator accounts.",
        });
      if (
        !input.active &&
        target.role === "SUPERADMIN" &&
        (await prisma.user.count({
          where: { role: "SUPERADMIN", active: true },
        })) <= 1
      )
        return res
          .status(409)
          .json({ error: "The last active Super Admin cannot be disabled." });
      const updated = await prisma.$transaction(async (tx) => {
        const user = await tx.user.update({
          where: { id: target.id },
          data: { active: input.active },
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
            active: true,
          },
        });
        if (!input.active)
          await tx.refreshToken.updateMany({
            where: { userId: target.id, revokedAt: null },
            data: { revokedAt: new Date() },
          });
        await tx.auditLog.create({
          data: {
            userId: req.user!.id,
            action: input.active ? "USER_ACTIVATED" : "USER_DISABLED",
            entityType: "User",
            entityId: target.id,
            before: { active: target.active },
            after: { active: input.active },
          },
        });
        return user;
      });
      res.json(updated);
    } catch (e) {
      next(e);
    }
  },
);

const profileInput = z.object({
  name: z.string().min(2),
  address: z.string().min(5),
  phone: z.string().optional(),
  state: z.string().min(2),
  stateCode: z.string().regex(/^\d{2}$/),
  gstin: z
    .string()
    .regex(/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/)
    .optional()
    .or(z.literal("")),
  drugLicense20: z.string().optional(),
  drugLicense21: z.string().optional(),
  registeredPharmacist: z.string().min(2),
  pharmacistRegistration: z.string().min(2),
  invoicePrefix: z.string().regex(/^[A-Z0-9]{1,3}$/),
});
operationsRouter.get("/compliance/profile", async (_req, res, next) => {
  try {
    res.json(await prisma.shopProfile.findUnique({ where: { id: "default" } }));
  } catch (e) {
    next(e);
  }
});
operationsRouter.put(
  "/compliance/profile",
  requireRole("SUPERADMIN", "ADMIN"),
  async (req, res, next) => {
    try {
      const input = profileInput.parse(req.body);
      res.json(
        await prisma.shopProfile.upsert({
          where: { id: "default" },
          create: { id: "default", ...input, gstin: input.gstin || null },
          update: { ...input, gstin: input.gstin || null },
        }),
      );
    } catch (e) {
      next(e);
    }
  },
);
operationsRouter.get(
  "/compliance/h1-register",
  requireRole("SUPERADMIN", "ADMIN"),
  async (_req, res, next) => {
    try {
      res.json(
        await prisma.prescriptionRecord.findMany({
          where: {
            sale: {
              items: {
                some: { medicine: { drugSchedule: { in: ["H1", "X"] } } },
              },
            },
          },
          include: {
            sale: { include: { items: { include: { medicine: true } } } },
          },
          orderBy: { createdAt: "desc" },
        }),
      );
    } catch (e) {
      next(e);
    }
  },
);

export function operationsErrorHandler(
  error: unknown,
  _req: any,
  res: any,
  next: any,
) {
  if (error instanceof z.ZodError)
    return res.status(422).json({
      error: "Please check the entered details",
      fields: error.flatten().fieldErrors,
    });
  if (error instanceof Error && error.message.startsWith("INSUFFICIENT:"))
    return res.status(409).json({
      error: `Not enough valid stock for ${error.message.split(":")[1]}`,
    });
  if (error instanceof Error && error.message === "PRESCRIPTION_REQUIRED")
    return res.status(422).json({
      error:
        "Prescription and prescriber details are required for this scheduled medicine.",
    });
  const conflicts: Record<string, string> = {
    STOCK_CHANGED: "Stock changed. Please review the bill.",
    INVALID_DISCOUNT: "Discount exceeds the bill subtotal.",
    RETURN_ITEM_INVALID: "A returned item does not belong to this invoice.",
    RETURN_QUANTITY_INVALID: "Return quantity exceeds the sold quantity.",
    EXPIRED_RETURN_RESTOCK:
      "Expired returned stock cannot be returned to saleable inventory.",
    NEGATIVE_STOCK: "Adjustment would make stock negative.",
    PURCHASE_EXPIRED_BATCH: "Expired stock cannot be received into inventory.",
    DUPLICATE_PURCHASE_LINE:
      "The same medicine and batch appears more than once on this purchase.",
    BATCH_EXPIRY_MISMATCH:
      "This batch already exists with a different expiry date. Verify the batch number.",
    SHOP_PROFILE_REQUIRED:
      "Configure the shop compliance profile before creating the first invoice.",
    INVALID_PAYMENT_ALLOCATION: "Add at least one valid payment amount.",
    PAYMENT_TOTAL_MISMATCH: "Payment amounts must exactly match the invoice total.",
    CREDIT_CUSTOMER_REQUIRED: "Select a registered customer before using credit.",
    CUSTOMER_CREDIT_LIMIT: "This sale would exceed the customer's credit limit.",
    CUSTOMER_INACTIVE: "This customer account is inactive.",
    PAYMENT_EXCEEDS_BALANCE: "Payment exceeds the customer's outstanding balance.",
  };
  if (error instanceof Error && conflicts[error.message])
    return res.status(409).json({ error: conflicts[error.message] });
  next(error);
}
