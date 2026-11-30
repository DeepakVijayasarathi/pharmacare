import type { DashboardData, Medicine, MedicineInput } from "./types";

const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:4000/api";

export async function getDashboard(): Promise<DashboardData> {
  const response = await fetch(`${API_URL}/dashboard`, {
    credentials: "include",
  });
  if (!response.ok) throw new Error("Dashboard data could not be loaded.");
  return response.json() as Promise<DashboardData>;
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    credentials: "include",
    headers: { "Content-Type": "application/json", ...options?.headers },
  });
  if (!response.ok) {
    const body = (await response
      .json()
      .catch(() => ({ error: "Request failed" }))) as { error?: string };
    throw new Error(body.error ?? "Request failed");
  }
  return response.status === 204
    ? (undefined as T)
    : (response.json() as Promise<T>);
}

export function getMedicines(params: {
  page: number;
  search: string;
  status: string;
}) {
  const query = new URLSearchParams({
    page: String(params.page),
    search: params.search,
    status: params.status,
  });
  return request<{
    items: Medicine[];
    pagination: { page: number; total: number; pages: number; limit: number };
  }>(`/medicines?${query}`);
}

export function saveMedicine(input: MedicineInput, id?: string) {
  return request<Medicine>(id ? `/medicines/${id}` : "/medicines", {
    method: id ? "PUT" : "POST",
    body: JSON.stringify(input),
  });
}

export function deactivateMedicine(id: string) {
  return request<void>(`/medicines/${id}`, { method: "DELETE" });
}

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: "SUPERADMIN" | "ADMIN" | "PHARMACIST";
}
export function getAuthStatus() {
  return request<{ needsSetup: boolean }>("/auth/status");
}
export function getCurrentUser() {
  return request<{ user: SessionUser }>("/auth/me");
}
export function login(email: string, password: string, remember = true) {
  return request<{ user: SessionUser }>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password, remember }),
  });
}
export function setupAdmin(name: string, email: string, password: string) {
  return request<{ user: SessionUser }>("/auth/setup", {
    method: "POST",
    body: JSON.stringify({ name, email, password }),
  });
}
export function logout() {
  return request<void>("/auth/logout", { method: "POST" });
}
export function billingSearch(q: string) {
  return request<
    Array<{
      id: string;
      name: string;
      strength: string | null;
      sku: string;
      stock: number;
      price: number;
      priceTiers: { quantity: number; price: number }[];
      taxRate: number;
      drugSchedule: "OTC" | "H" | "H1" | "X";
    }>
  >(`/billing/search?q=${encodeURIComponent(q)}`);
}
export function createSale(input: unknown) {
  return request<{ id: string; invoiceNumber: string; total: number }>(
    "/sales",
    { method: "POST", body: JSON.stringify(input) },
  );
}
export function getInvoice(id: string) {
  return request<any>(`/sales/${id}/invoice`);
}
export function getSales() {
  return request<any[]>("/sales");
}
export function createSaleReturn(saleId: string, input: unknown) {
  return request<any>(`/sales/${saleId}/returns`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}
export interface CustomerAccount {
  id: string;
  name: string;
  phone: string;
  email?: string | null;
  address?: string | null;
  gstin?: string | null;
  creditLimit: number;
  balance: number;
}
export function getCustomers(search = "") {
  return request<CustomerAccount[]>(`/customers?search=${encodeURIComponent(search)}`);
}
export function createCustomer(input: unknown) {
  return request<CustomerAccount>("/customers", {
    method: "POST",
    body: JSON.stringify(input),
  });
}
export function getCustomerLedger(id: string) {
  return request<any>(`/customers/${id}/ledger`);
}
export function recordCustomerPayment(id: string, input: unknown) {
  return request<any>(`/customers/${id}/payments`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}
export function adjustStock(batchId: string, quantity: number, reason: string) {
  return request<any>(`/inventory/${batchId}/adjust`, {
    method: "POST",
    body: JSON.stringify({ quantity, reason }),
  });
}
export function getOperationData(path: string) {
  return request<any[]>(`/${path}`);
}
export function createOperation(path: string, input: unknown) {
  return request<any>(`/${path}`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}
export function setUserStatus(id: string, active: boolean) {
  return request<any>(`/users/${id}/status`, {
    method: "PATCH",
    body: JSON.stringify({ active }),
  });
}
export function getReportSummary(from?: string, to?: string) {
  const query =
    from && to
      ? `?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`
      : "";
  return request<{
    invoices: number;
    returns: number;
    revenue: number;
    refunds: number;
    purchases: number;
    estimatedProfit: number;
    tax: number;
    cgst: number;
    sgst: number;
    igst: number;
  }>(`/reports/summary${query}`);
}
export function changePassword(currentPassword: string, newPassword: string) {
  return request<void>("/auth/change-password", {
    method: "POST",
    body: JSON.stringify({ currentPassword, newPassword }),
  });
}
export function getReportAnalytics(from: string, to: string) {
  return request<{ products: any[]; cashiers: any[] }>(`/reports/analytics?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`);
}
export function getComplianceProfile() {
  return request<Record<string, string> | null>("/compliance/profile");
}
export function saveComplianceProfile(input: Record<string, string>) {
  return request<Record<string, string>>("/compliance/profile", {
    method: "PUT",
    body: JSON.stringify(input),
  });
}
export function getH1Register() {
  return request<any[]>("/compliance/h1-register");
}
export function getSystemReadiness() {
  return request<{
    status: string;
    database: string;
    environment: string;
    activeSuperAdmins: number;
    activeUsers: number;
    backup: {
      file: string;
      createdAt: string;
      size: number;
      ageHours: number;
    } | null;
    backupFresh: boolean;
    uptimeSeconds: number;
    configuration: Record<string, boolean>;
    warnings: string[];
  }>("/system/readiness");
}
