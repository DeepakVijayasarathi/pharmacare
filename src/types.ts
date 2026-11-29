export interface DashboardData {
  summary: {
    totalMedicines: number;
    totalSales: number;
    todayRevenue: number;
    lowStockCount: number;
    expiredCount: number;
  };
  revenueTrend: { date: string; revenue: number }[];
  expiringBatches: {
    id: string;
    medicineName: string;
    batchNumber: string;
    quantity: number;
    expiryDate: string;
  }[];
  recentSales: {
    id: string;
    invoiceNumber: string;
    customerName: string;
    itemCount: number;
    total: number;
    cashier: string;
    createdAt: string;
  }[];
}

export interface Medicine {
  id: string;
  name: string;
  genericName: string | null;
  sku: string;
  barcode: string | null;
  manufacturer: string;
  strength: string | null;
  dosageForm: string | null;
  description: string | null;
  prescriptionRequired: boolean;
  taxRate: number;
  hsnCode?: string | null;
  drugSchedule?: 'OTC' | 'H' | 'H1' | 'X';
  unit?: string;
  lowStockLevel: number;
  active: boolean;
  stock: number;
  batchCount: number;
  nextExpiry: string | null;
  category: { id: string; name: string };
  batches: { id: string; batchNumber: string; quantity: number; purchasePrice: number; sellingPrice: number; expiryDate: string }[];
}

export interface MedicineInput {
  name: string; genericName?: string; sku: string; barcode?: string; manufacturer: string;
  category: string; strength?: string; dosageForm?: string; description?: string;
  lowStockLevel: number; taxRate: number; prescriptionRequired: boolean; active: boolean;
  hsnCode?: string; drugSchedule?: 'OTC' | 'H' | 'H1' | 'X'; unit?: string;
}
