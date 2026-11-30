import { useEffect, useState } from "react";
import {
  Boxes,
  ClipboardList,
  PackagePlus,
  Plus,
  Search,
  ScrollText,
  Trash2,
  Truck,
  Users,
  X,
} from "lucide-react";
import {
  adjustStock,
  createOperation,
  getOperationData,
  getReportAnalytics,
  getReportSummary,
  setUserStatus,
} from "./api";

type Row = Record<string, any>;
type PurchaseLine = {
  medicineId: string;
  batchNumber: string;
  expiryDate: string;
  quantity: string;
  purchasePrice: string;
  sellingPrice: string;
};
const emptyPurchaseLine = (): PurchaseLine => ({
  medicineId: "",
  batchNumber: "",
  expiryDate: "",
  quantity: "1",
  purchasePrice: "",
  sellingPrice: "",
});
const configs: Record<
  string,
  { path: string; icon: typeof Boxes; description: string }
> = {
  Inventory: {
    path: "inventory",
    icon: Boxes,
    description: "Every batch, expiry and stock warning in one view.",
  },
  Purchases: {
    path: "purchases",
    icon: PackagePlus,
    description: "Receive supplier stock and update inventory automatically.",
  },
  Suppliers: {
    path: "suppliers",
    icon: Truck,
    description: "Manage the suppliers your shop buys from.",
  },
  Users: {
    path: "users",
    icon: Users,
    description: "Control administrator and pharmacist access.",
  },
  "Audit Logs": {
    path: "audit-logs",
    icon: ScrollText,
    description: "Immutable security and operational activity evidence.",
  },
};

function CreateModal({
  type,
  currentRole,
  onClose,
  onSaved,
}: {
  type: string;
  currentRole?: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState<Record<string, string>>({
    role: "PHARMACIST",
    tax: "0",
    quantity: "1",
  });
  const [suppliers, setSuppliers] = useState<Row[]>([]);
  const [medicines, setMedicines] = useState<Row[]>([]);
  const [purchaseItems, setPurchaseItems] = useState<PurchaseLine[]>([
    emptyPurchaseLine(),
  ]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (type === "Purchases")
      Promise.all([
        getOperationData("suppliers"),
        getOperationData("catalog/options"),
      ]).then(([s, m]) => {
        setSuppliers(s);
        setMedicines(m);
      });
  }, [type]);
  const set = (key: string, value: string) =>
    setForm((f) => ({ ...f, [key]: value }));
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (type === "Suppliers") await createOperation("suppliers", form);
      if (type === "Users") await createOperation("users", form);
      if (type === "Purchases")
        await createOperation("purchases", {
          supplierId: form.supplierId,
          referenceNumber: form.referenceNumber,
          tax: Number(form.tax),
          items: purchaseItems.map((item) => ({
            ...item,
            quantity: Number(item.quantity),
            purchasePrice: Number(item.purchasePrice),
            sellingPrice: Number(item.sellingPrice),
          })),
        });
      onSaved();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="modal-backdrop">
      <div
        className={`modal compact-modal ${type === "Purchases" ? "purchase-modal" : ""}`}
      >
        <div className="modal-head">
          <div>
            <span className="eyebrow">QUICK ENTRY</span>
            <h2>
              {type === "Purchases"
                ? "Receive stock"
                : `Add ${type.slice(0, -1).toLowerCase()}`}
            </h2>
            <p>Required details only—keep the counter moving.</p>
          </div>
          <button onClick={onClose}>
            <X />
          </button>
        </div>
        <form onSubmit={submit}>
          <div className="form-grid">
            {type === "Suppliers" && (
              <>
                <label>
                  <span>Supplier name *</span>
                  <input
                    required
                    onChange={(e) => set("name", e.target.value)}
                  />
                </label>
                <label>
                  <span>Phone *</span>
                  <input
                    required
                    onChange={(e) => set("phone", e.target.value)}
                  />
                </label>
                <label>
                  <span>Contact person</span>
                  <input
                    onChange={(e) => set("contactPerson", e.target.value)}
                  />
                </label>
                <label>
                  <span>Email</span>
                  <input
                    type="email"
                    onChange={(e) => set("email", e.target.value)}
                  />
                </label>
                <label className="wide">
                  <span>Address</span>
                  <textarea onChange={(e) => set("address", e.target.value)} />
                </label>
                <label>
                  <span>GSTIN / tax number</span>
                  <input
                    maxLength={15}
                    onChange={(e) =>
                      set("taxNumber", e.target.value.toUpperCase())
                    }
                  />
                </label>
              </>
            )}
            {type === "Users" && (
              <>
                <label>
                  <span>Full name *</span>
                  <input
                    required
                    onChange={(e) => set("name", e.target.value)}
                  />
                </label>
                <label>
                  <span>Email *</span>
                  <input
                    required
                    type="email"
                    onChange={(e) => set("email", e.target.value)}
                  />
                </label>
                <label>
                  <span>Temporary password *</span>
                  <input
                    required
                    minLength={8}
                    type="password"
                    onChange={(e) => set("password", e.target.value)}
                  />
                </label>
                <label>
                  <span>Role</span>
                  <select
                    value={form.role}
                    onChange={(e) => set("role", e.target.value)}
                  >
                    <option value="PHARMACIST">Pharmacist</option>
                    {currentRole === "SUPERADMIN" && (
                      <option value="ADMIN">Administrator</option>
                    )}
                    {currentRole === "SUPERADMIN" && (
                      <option value="SUPERADMIN">Super Admin</option>
                    )}
                  </select>
                </label>
              </>
            )}
            {type === "Purchases" && (
              <>
                <label>
                  <span>Supplier *</span>
                  <select
                    required
                    onChange={(e) => set("supplierId", e.target.value)}
                  >
                    <option value="">Choose supplier</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span>Invoice/reference *</span>
                  <input
                    required
                    onChange={(e) => set("referenceNumber", e.target.value)}
                  />
                </label>
                <div className="wide purchase-lines">
                  <div className="purchase-lines-head">
                    <span>Invoice items *</span>
                    <button
                      type="button"
                      className="secondary mini-action"
                      onClick={() =>
                        setPurchaseItems((items) => [
                          ...items,
                          emptyPurchaseLine(),
                        ])
                      }
                    >
                      <Plus size={14} />
                      Add line
                    </button>
                  </div>
                  {purchaseItems.map((line, index) => (
                    <div className="purchase-line" key={index}>
                      <label>
                        <span>Medicine</span>
                        <select
                          required
                          value={line.medicineId}
                          onChange={(e) =>
                            setPurchaseItems((items) =>
                              items.map((item, i) =>
                                i === index
                                  ? { ...item, medicineId: e.target.value }
                                  : item,
                              ),
                            )
                          }
                        >
                          <option value="">Choose medicine</option>
                          {medicines.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name} {m.strength ?? ""} · {m.sku}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        <span>Batch</span>
                        <input
                          required
                          value={line.batchNumber}
                          onChange={(e) =>
                            setPurchaseItems((items) =>
                              items.map((item, i) =>
                                i === index
                                  ? {
                                      ...item,
                                      batchNumber: e.target.value.toUpperCase(),
                                    }
                                  : item,
                              ),
                            )
                          }
                        />
                      </label>
                      <label>
                        <span>Expiry</span>
                        <input
                          required
                          type="date"
                          value={line.expiryDate}
                          onChange={(e) =>
                            setPurchaseItems((items) =>
                              items.map((item, i) =>
                                i === index
                                  ? { ...item, expiryDate: e.target.value }
                                  : item,
                              ),
                            )
                          }
                        />
                      </label>
                      <label>
                        <span>Qty</span>
                        <input
                          required
                          min="1"
                          type="number"
                          value={line.quantity}
                          onChange={(e) =>
                            setPurchaseItems((items) =>
                              items.map((item, i) =>
                                i === index
                                  ? { ...item, quantity: e.target.value }
                                  : item,
                              ),
                            )
                          }
                        />
                      </label>
                      <label>
                        <span>Buy ₹</span>
                        <input
                          required
                          min="0"
                          step="0.01"
                          type="number"
                          value={line.purchasePrice}
                          onChange={(e) =>
                            setPurchaseItems((items) =>
                              items.map((item, i) =>
                                i === index
                                  ? { ...item, purchasePrice: e.target.value }
                                  : item,
                              ),
                            )
                          }
                        />
                      </label>
                      <label>
                        <span>Sell ₹</span>
                        <input
                          required
                          min="0"
                          step="0.01"
                          type="number"
                          value={line.sellingPrice}
                          onChange={(e) =>
                            setPurchaseItems((items) =>
                              items.map((item, i) =>
                                i === index
                                  ? { ...item, sellingPrice: e.target.value }
                                  : item,
                              ),
                            )
                          }
                        />
                      </label>
                      <b className="line-total">
                        ₹
                        {(
                          Number(line.quantity) * Number(line.purchasePrice)
                        ).toFixed(2)}
                      </b>
                      <button
                        type="button"
                        className="icon-btn danger"
                        disabled={purchaseItems.length === 1}
                        onClick={() =>
                          setPurchaseItems((items) =>
                            items.filter((_, i) => i !== index),
                          )
                        }
                        aria-label="Remove purchase line"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  ))}
                  <div className="purchase-subtotal">
                    Items subtotal{" "}
                    <b>
                      ₹
                      {purchaseItems
                        .reduce(
                          (sum, item) =>
                            sum +
                            Number(item.quantity) * Number(item.purchasePrice),
                          0,
                        )
                        .toFixed(2)}
                    </b>
                  </div>
                </div>
                <label>
                  <span>Invoice tax</span>
                  <input
                    min="0"
                    step="0.01"
                    type="number"
                    value={form.tax}
                    onChange={(e) => set("tax", e.target.value)}
                  />
                </label>
              </>
            )}
          </div>
          {error && <div className="form-error">{error}</div>}
          <div className="modal-actions">
            <button type="button" className="secondary" onClick={onClose}>
              Cancel
            </button>
            <button className="primary" disabled={busy}>
              {busy ? "Saving…" : "Save record"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function OperationsPage({
  type,
  canManage = true,
  currentRole,
}: {
  type: string;
  canManage?: boolean;
  currentRole?: "SUPERADMIN" | "ADMIN" | "PHARMACIST";
}) {
  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState("");
  const [modal, setModal] = useState(false);
  const [search, setSearch] = useState("");
  const [adjusting, setAdjusting] = useState<Row>();
  const [adjustment, setAdjustment] = useState("");
  const [reason, setReason] = useState("Physical stock correction");
  const cfg = configs[type];
  const Icon = cfg.icon;
  const load = () =>
    getOperationData(
      `${cfg.path}${type === "Inventory" && search ? `?search=${encodeURIComponent(search)}` : ""}`,
    )
      .then(setRows)
      .catch((e) => setError(e.message));
  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [type, search]);
  return (
    <section className="page">
      <div className="page-title">
        <div>
          <span>SHOP OPERATIONS</span>
          <h1>{type}</h1>
          <p>{cfg.description}</p>
        </div>
        {["Purchases", "Suppliers", "Users"].includes(type) &&
          (type === "Purchases" || canManage) && (
            <button className="primary" onClick={() => setModal(true)}>
              <Plus size={18} />
              {type === "Purchases"
                ? "Receive stock"
                : `Add ${type.slice(0, -1)}`}
            </button>
          )}
      </div>
      {type === "Inventory" && (
        <label className="search ops-search">
          <Search size={18} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search medicine, SKU or barcode"
          />
        </label>
      )}
      {error && <div className="error-banner">{error}</div>}
      <article className="panel ops-list">
        {!rows.length ? (
          <div className="empty">
            <Icon />
            <span>No {type.toLowerCase()} records yet</span>
          </div>
        ) : (
          rows.map((r, i) => (
            <div className="ops-row" key={r.id ?? i}>
              <Icon />
              <div>
                <b>{r.action ?? r.name ?? r.referenceNumber ?? r.email}</b>
                <span>
                  {r.action
                    ? `${r.entityType}${r.entityId ? ` · ${r.entityId}` : ""} · ${r.user?.name ?? "System"} · ${new Date(r.createdAt).toLocaleString("en-IN")}`
                    : r.batchNumber
                      ? `Batch ${r.batchNumber} · expires ${new Date(r.expiryDate).toLocaleDateString("en-IN")} · ${r.quantity} units`
                      : (r.phone ??
                        r.role ??
                        `${r._count?.items ?? r._count?.purchases ?? 0} entries`)}
                </span>
              </div>
              <strong>
                {r.action
                  ? "AUDITED"
                  : (r.status ??
                    (r.total
                      ? `₹${Number(r.total).toFixed(2)}`
                      : r.active === false
                        ? "Inactive"
                        : "Active"))}
              </strong>
              {type === "Inventory" && canManage && (
                <button
                  className="secondary mini-action"
                  onClick={() => setAdjusting(r)}
                >
                  Adjust
                </button>
              )}
              {type === "Users" &&
                canManage &&
                (currentRole === "SUPERADMIN" || r.role === "PHARMACIST") && (
                  <button
                    className="secondary mini-action"
                    onClick={async () => {
                      try {
                        await setUserStatus(r.id, !r.active);
                        await load();
                      } catch (e) {
                        setError((e as Error).message);
                      }
                    }}
                  >
                    {r.active ? "Disable" : "Activate"}
                  </button>
                )}
            </div>
          ))
        )}
      </article>
      {modal && (
        <CreateModal
          type={type}
          currentRole={currentRole}
          onClose={() => setModal(false)}
          onSaved={() => {
            setModal(false);
            load();
          }}
        />
      )}
      {adjusting && (
        <div className="modal-backdrop">
          <div className="modal compact-modal">
            <div className="modal-head">
              <div>
                <h2>Adjust {adjusting.name}</h2>
                <p>Current batch stock: {adjusting.quantity}</p>
              </div>
              <button onClick={() => setAdjusting(undefined)}>
                <X />
              </button>
            </div>
            <form
              onSubmit={async (event) => {
                event.preventDefault();
                try {
                  await adjustStock(adjusting.id, Number(adjustment), reason);
                  setAdjusting(undefined);
                  setAdjustment("");
                  load();
                } catch (e) {
                  setError((e as Error).message);
                }
              }}
            >
              <div className="form-grid">
                <label>
                  <span>Change quantity</span>
                  <input
                    required
                    type="number"
                    value={adjustment}
                    onChange={(e) => setAdjustment(e.target.value)}
                    placeholder="Use -5 or 10"
                  />
                </label>
                <label>
                  <span>Reason</span>
                  <input
                    required
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                  />
                </label>
              </div>
              <div className="modal-actions">
                <button
                  type="button"
                  className="secondary"
                  onClick={() => setAdjusting(undefined)}
                >
                  Cancel
                </button>
                <button className="primary">Apply adjustment</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}

export function ReportsPage() {
  const today = new Date().toISOString().slice(0, 10);
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [d, setD] = useState<{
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
  }>();
  const [analytics, setAnalytics] = useState<{ products: any[]; cashiers: any[] }>({ products: [], cashiers: [] });
  const load = () => Promise.all([getReportSummary(from, to), getReportAnalytics(from, to)]).then(([summary, detail]) => { setD(summary); setAnalytics(detail); });
  const exportCsv = () => {
    const rows: unknown[][] = [["Report", "From", "To", "Value"], ...Object.entries(d ?? {}).map(([key, value]) => [key, from, to, value]), [], ["Top products", "SKU", "Quantity", "Revenue"], ...analytics.products.map((p) => [p.name, p.sku, p.quantity, p.revenue]), [], ["Cashier", "Invoices", "Revenue"], ...analytics.cashiers.map((c) => [c.name, c.invoices, c.revenue])];
    const csv = rows.map((row) => row.map((cell) => `"${String(cell ?? "").replaceAll('"', '""')}"`).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a"); link.href = url; link.download = `pharmacare-report-${from}-${to}.csv`; link.click(); URL.revokeObjectURL(url);
  };
  useEffect(() => {
    void load();
  }, []);
  return (
    <section className="page">
      <div className="page-title">
        <div>
          <span>BUSINESS REPORTS</span>
          <h1>Reports</h1>
          <p>Sales, purchase, profit and GST totals for any date range.</p>
        </div>
        <div className="report-filter">
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
          <button className="primary" onClick={load}>
            Apply
          </button>
          <button className="secondary" onClick={exportCsv} disabled={!d}>Export CSV</button>
        </div>
      </div>
      <div className="report-cards">
        {[
          ["Invoices", d?.invoices],
          ["Credit notes", d?.returns],
          ["Sales", d?.revenue],
          ["Refunds", d?.refunds],
          ["Purchases", d?.purchases],
          ["Gross profit", d?.estimatedProfit],
          ["GST collected", d?.tax],
          ["CGST", d?.cgst],
          ["SGST", d?.sgst],
          ["IGST", d?.igst],
        ].map(([k, v]) => (
          <article className="panel" key={String(k)}>
            <ClipboardList />
            <span>{k}</span>
            <b>
              {k === "Invoices" || k === "Credit notes"
                ? (v ?? 0)
                : `₹${Number(v ?? 0).toFixed(2)}`}
            </b>
          </article>
        ))}
      </div>
      <div className="analytics-grid">
        <article className="panel analytics-table"><h2>Top products</h2><p>Sales value and quantity for the selected period.</p><div className="table-wrap"><table><thead><tr><th>Medicine</th><th>SKU</th><th>Qty</th><th>Revenue</th></tr></thead><tbody>{analytics.products.map((p) => <tr key={p.id}><td>{p.name} {p.strength}</td><td>{p.sku}</td><td>{p.quantity}</td><td>₹{Number(p.revenue).toFixed(2)}</td></tr>)}</tbody></table></div></article>
        <article className="panel analytics-table"><h2>Cashier performance</h2><p>Invoice throughput and billed value.</p><div className="table-wrap"><table><thead><tr><th>Cashier</th><th>Invoices</th><th>Revenue</th></tr></thead><tbody>{analytics.cashiers.map((c) => <tr key={c.id}><td>{c.name}</td><td>{c.invoices}</td><td>₹{Number(c.revenue).toFixed(2)}</td></tr>)}</tbody></table></div></article>
      </div>
    </section>
  );
}
