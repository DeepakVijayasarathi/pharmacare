import { endOfDay, startOfDay, subDays } from "date-fns";
import type { PrismaClient } from "@prisma/client";

export async function getDashboardData(db: PrismaClient, now = new Date()) {
  const todayStart = startOfDay(now);
  const todayEnd = endOfDay(now);
  const expiryAlertDate = endOfDay(
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + 30),
  );

  const [
    medicineCount,
    allSales,
    todaySales,
    todayReturns,
    batches,
    expiringBatches,
    recentSales,
  ] = await Promise.all([
    db.medicine.count({ where: { active: true } }),
    db.sale.aggregate({ _count: true, _sum: { total: true } }),
    db.sale.aggregate({
      where: { createdAt: { gte: todayStart, lte: todayEnd } },
      _sum: { total: true },
    }),
    db.saleReturn.aggregate({
      where: { createdAt: { gte: todayStart, lte: todayEnd } },
      _sum: { total: true },
    }),
    db.medicineBatch.findMany({
      where: { medicine: { active: true } },
      select: {
        quantity: true,
        expiryDate: true,
        medicineId: true,
        medicine: { select: { lowStockLevel: true } },
      },
    }),
    db.medicineBatch.findMany({
      where: {
        quantity: { gt: 0 },
        expiryDate: { gte: now, lte: expiryAlertDate },
      },
      include: { medicine: { select: { name: true } } },
      orderBy: { expiryDate: "asc" },
      take: 5,
    }),
    db.sale.findMany({
      include: {
        user: { select: { name: true } },
        _count: { select: { items: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 5,
    }),
  ]);

  const stockByMedicine = new Map<
    string,
    { quantity: number; threshold: number }
  >();
  for (const batch of batches) {
    const current = stockByMedicine.get(batch.medicineId) ?? {
      quantity: 0,
      threshold: batch.medicine.lowStockLevel,
    };
    current.quantity += batch.quantity;
    stockByMedicine.set(batch.medicineId, current);
  }

  const lowStockCount = [...stockByMedicine.values()].filter(
    (item) => item.quantity <= item.threshold,
  ).length;
  const expiredCount = batches.filter(
    (batch) => batch.quantity > 0 && batch.expiryDate < now,
  ).length;

  const revenueTrend = await Promise.all(
    Array.from({ length: 7 }, async (_, index) => {
      const date = subDays(now, 6 - index);
      const range = { gte: startOfDay(date), lte: endOfDay(date) };
      const [result, refunds] = await Promise.all([
        db.sale.aggregate({
          where: { createdAt: range },
          _sum: { total: true },
        }),
        db.saleReturn.aggregate({
          where: { createdAt: range },
          _sum: { total: true },
        }),
      ]);
      return {
        date: date.toISOString(),
        revenue:
          Number(result._sum.total ?? 0) - Number(refunds._sum.total ?? 0),
      };
    }),
  );

  return {
    summary: {
      totalMedicines: medicineCount,
      totalSales: allSales._count,
      todayRevenue:
        Number(todaySales._sum.total ?? 0) -
        Number(todayReturns._sum.total ?? 0),
      lowStockCount,
      expiredCount,
    },
    revenueTrend,
    expiringBatches: expiringBatches.map((batch) => ({
      id: batch.id,
      medicineName: batch.medicine.name,
      batchNumber: batch.batchNumber,
      quantity: batch.quantity,
      expiryDate: batch.expiryDate.toISOString(),
    })),
    recentSales: recentSales.map((sale) => ({
      id: sale.id,
      invoiceNumber: sale.invoiceNumber,
      customerName: sale.customerName ?? "Walk-in customer",
      itemCount: sale._count.items,
      total: Number(sale.total),
      cashier: sale.user.name,
      createdAt: sale.createdAt.toISOString(),
    })),
  };
}
