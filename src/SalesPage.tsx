import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  History,
  Minus,
  Plus,
  Printer,
  RotateCcw,
  Search,
  ShoppingCart,
  Trash2,
  X,
} from "lucide-react";
import {
  billingSearch,
  createSale,
  createSaleReturn,
  getInvoice,
  getSales,
} from "./api";

const money = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
});
type Product = {
  id: string;
  name: string;
  strength: string | null;
  sku: string;
  stock: number;
  price: number;
  priceTiers: { quantity: number; price: number }[];
  taxRate: number;
  drugSchedule: "OTC" | "H" | "H1" | "X";
};
type InvoiceData = { profile: any; sale: any };

function lineAmount(product: Product, quantity: number) {
  let remaining = quantity;
  return product.priceTiers.reduce((sum, tier) => {
    const take = Math.min(remaining, tier.quantity);
    remaining -= take;
    return sum + take * tier.price;
  }, 0);
}

function Invoice({
  data,
  close,
  startReturn,
}: {
  data: InvoiceData;
  close: () => void;
  startReturn: () => void;
}) {
  const { sale, profile } = data;
  return (
    <div className="modal-backdrop invoice-backdrop">
      <article className="modal invoice-modal printable-invoice">
        <div className="invoice-actions no-print">
          <button
            className="secondary"
            onClick={startReturn}
            disabled={sale.status === "RETURNED"}
          >
            <RotateCcw size={16} />
            Return items
          </button>
          <button className="primary" onClick={() => window.print()}>
            <Printer size={16} />
            Print invoice
          </button>
          <button
            className="icon-btn"
            onClick={close}
            aria-label="Close invoice"
          >
            <X />
          </button>
        </div>
        <header className="invoice-header">
          <div>
            <h1>{profile?.name ?? "Pharmacy"}</h1>
            <p>{profile?.address}</p>
            <p>
              {profile?.phone}
              {profile?.gstin ? ` · GSTIN ${profile.gstin}` : ""}
            </p>
            <p>
              Drug licence:{" "}
              {[profile?.drugLicense20, profile?.drugLicense21]
                .filter(Boolean)
                .join(" / ") || "Not configured"}
            </p>
          </div>
          <div>
            <b>TAX INVOICE</b>
            <strong>{sale.invoiceNumber}</strong>
            <span>{new Date(sale.createdAt).toLocaleString("en-IN")}</span>
            <span>Payment: {sale.paymentMethod}</span>
          </div>
        </header>
        <section className="invoice-party">
          <div>
            <small>BILLED TO</small>
            <b>{sale.customerName || "Walk-in customer"}</b>
            <span>{sale.customerAddress}</span>
            <span>{sale.customerGstin && `GSTIN ${sale.customerGstin}`}</span>
          </div>
          <div>
            <small>PLACE OF SUPPLY</small>
            <b>{sale.placeOfSupply || profile?.state}</b>
            <span>Cashier: {sale.user?.name}</span>
            <span>Status: {sale.status}</span>
          </div>
        </section>
        <div className="table-wrap">
          <table className="invoice-table">
            <thead>
              <tr>
                <th>Medicine</th>
                <th>HSN</th>
                <th>Batch / Expiry</th>
                <th>Qty</th>
                <th>Rate</th>
                <th>GST</th>
                <th className="right">Amount</th>
              </tr>
            </thead>
            <tbody>
              {sale.items.map((item: any) => (
                <tr key={item.id}>
                  <td>
                    <b>
                      {item.medicine.name} {item.medicine.strength}
                    </b>
                    <small>{item.unit}</small>
                  </td>
                  <td>{item.hsnCode || "—"}</td>
                  <td>
                    {item.batch.batchNumber}
                    <small>
                      {new Date(item.batch.expiryDate).toLocaleDateString(
                        "en-IN",
                      )}
                    </small>
                  </td>
                  <td>{item.quantity}</td>
                  <td>{money.format(Number(item.unitPrice))}</td>
                  <td>{Number(item.taxRate)}%</td>
                  <td className="right">{money.format(Number(item.total))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <section className="invoice-bottom">
          <div>
            <p>Registered pharmacist</p>
            <b>{profile?.registeredPharmacist || "Not configured"}</b>
            <span>Reg. {profile?.pharmacistRegistration || "—"}</span>
            <small>
              Returns are accepted only according to pharmacy policy and
              applicable law.
            </small>
          </div>
          <div className="invoice-totals">
            <span>
              Subtotal <b>{money.format(Number(sale.subtotal))}</b>
            </span>
            <span>
              Discount <b>− {money.format(Number(sale.discount))}</b>
            </span>
            {Number(sale.cgst) > 0 && (
              <>
                <span>
                  CGST <b>{money.format(Number(sale.cgst))}</b>
                </span>
                <span>
                  SGST <b>{money.format(Number(sale.sgst))}</b>
                </span>
              </>
            )}
            {Number(sale.igst) > 0 && (
              <span>
                IGST <b>{money.format(Number(sale.igst))}</b>
              </span>
            )}
            <strong>
              Grand total <b>{money.format(Number(sale.total))}</b>
            </strong>
            {sale.returns?.length > 0 && (
              <span className="refund-line">
                Credit notes{" "}
                <b>
                  −{" "}
                  {money.format(
                    sale.returns.reduce(
                      (sum: number, entry: any) => sum + Number(entry.total),
                      0,
                    ),
                  )}
                </b>
              </span>
            )}
          </div>
        </section>
      </article>
    </div>
  );
}

function ReturnDialog({
  data,
  close,
  completed,
}: {
  data: InvoiceData;
  close: () => void;
  completed: (message: string) => void;
}) {
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [reason, setReason] = useState("");
  const [restock, setRestock] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit() {
    const items = Object.entries(quantities)
      .filter(([, quantity]) => quantity > 0)
      .map(([saleItemId, quantity]) => ({ saleItemId, quantity }));
    if (!items.length || reason.trim().length < 3)
      return setError("Select a quantity and enter a clear return reason.");
    setBusy(true);
    try {
      const result = await createSaleReturn(data.sale.id, {
        items,
        reason,
        restock,
      });
      completed(`Credit note ${result.creditNoteNumber} created.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="modal-backdrop">
      <div className="modal return-modal">
        <div className="modal-head">
          <div>
            <span className="eyebrow">CREDIT NOTE</span>
            <h2>Return invoice items</h2>
            <p>
              {data.sale.invoiceNumber} · Refund includes the original discount
              adjustment.
            </p>
          </div>
          <button onClick={close}>
            <X />
          </button>
        </div>
        <div className="return-body">
          {data.sale.items.map((item: any) => {
            const returned = item.returnItems.reduce(
              (sum: number, entry: any) => sum + entry.quantity,
              0,
            );
            const available = item.quantity - returned;
            return (
              <div className="return-row" key={item.id}>
                <div>
                  <b>
                    {item.medicine.name} {item.medicine.strength}
                  </b>
                  <span>
                    Batch {item.batch.batchNumber} · Sold {item.quantity} ·
                    Returned {returned}
                  </span>
                </div>
                <input
                  aria-label={`Return quantity for ${item.medicine.name}`}
                  type="number"
                  min="0"
                  max={available}
                  disabled={!available}
                  value={quantities[item.id] ?? 0}
                  onChange={(e) =>
                    setQuantities({
                      ...quantities,
                      [item.id]: Math.min(
                        available,
                        Math.max(0, Number(e.target.value)),
                      ),
                    })
                  }
                />
              </div>
            );
          })}
          <label>
            Reason
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Damaged pack, billing correction, customer return…"
            />
          </label>
          <label className="return-check">
            <input
              type="checkbox"
              checked={restock}
              onChange={(e) => setRestock(e.target.checked)}
            />
            <span>
              <b>Return to saleable stock</b>
              <small>
                Enable only after a pharmacist confirms the sealed pack is
                intact and unexpired.
              </small>
            </span>
          </label>
          {error && <div className="form-error">{error}</div>}
          <div className="modal-actions">
            <button className="secondary" onClick={close}>
              Cancel
            </button>
            <button className="primary" disabled={busy} onClick={submit}>
              {busy ? "Creating…" : "Create credit note"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function SalesPage() {
  const [mode, setMode] = useState<"counter" | "history">("counter");
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Product[]>([]);
  const [cart, setCart] = useState<Array<Product & { quantity: number }>>([]);
  const [discount, setDiscount] = useState(0);
  const [payment, setPayment] = useState("CASH");
  const [customer, setCustomer] = useState("");
  const [customerAddress, setCustomerAddress] = useState("");
  const [customerGstin, setCustomerGstin] = useState("");
  const [placeOfSupply, setPlaceOfSupply] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [sales, setSales] = useState<any[]>([]);
  const [invoice, setInvoice] = useState<InvoiceData>();
  const [returning, setReturning] = useState(false);
  const [rx, setRx] = useState({
    patientAddress: "",
    prescriberName: "",
    prescriberAddress: "",
    prescriptionNumber: "",
  });
  useEffect(() => {
    const timer = setTimeout(
      () =>
        billingSearch(q)
          .then(setResults)
          .catch(() => setResults([])),
      200,
    );
    return () => clearTimeout(timer);
  }, [q]);
  useEffect(() => {
    if (mode === "history")
      getSales()
        .then(setSales)
        .catch((e) => setMessage((e as Error).message));
  }, [mode]);
  const subtotal = useMemo(
    () => cart.reduce((sum, item) => sum + lineAmount(item, item.quantity), 0),
    [cart],
  );
  const tax = useMemo(() => {
    const grossTax = cart.reduce(
      (sum, item) =>
        sum + (lineAmount(item, item.quantity) * item.taxRate) / 100,
      0,
    );
    return subtotal > 0
      ? grossTax * ((subtotal - Math.min(discount, subtotal)) / subtotal)
      : 0;
  }, [cart, discount, subtotal]);
  const total = Math.max(0, subtotal - discount + tax);
  const scheduled = cart.some((item) => item.drugSchedule !== "OTC");
  function add(product: Product) {
    setCart((current) => {
      const found = current.find((item) => item.id === product.id);
      return found
        ? current.map((item) =>
            item.id === product.id
              ? { ...item, quantity: Math.min(item.quantity + 1, item.stock) }
              : item,
          )
        : [...current, { ...product, quantity: 1 }];
    });
    setQ("");
  }
  function qty(id: string, amount: number) {
    setCart((current) =>
      current.map((item) =>
        item.id === id
          ? {
              ...item,
              quantity: Math.max(
                1,
                Math.min(Number.isFinite(amount) ? amount : 1, item.stock),
              ),
            }
          : item,
      ),
    );
  }
  async function openInvoice(id: string) {
    setBusy(true);
    try {
      setInvoice(await getInvoice(id));
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function checkout() {
    setBusy(true);
    setMessage("");
    try {
      const sale = await createSale({
        customerName: customer || undefined,
        customerAddress: customerAddress || undefined,
        customerGstin: customerGstin || undefined,
        placeOfSupply: placeOfSupply || undefined,
        discount,
        paymentMethod: payment,
        prescription: scheduled ? { patientName: customer, ...rx } : undefined,
        items: cart.map((item) => ({
          medicineId: item.id,
          quantity: item.quantity,
        })),
      });
      setMessage(`Invoice ${sale.invoiceNumber} completed`);
      setCart([]);
      setDiscount(0);
      setCustomer("");
      setCustomerAddress("");
      setCustomerGstin("");
      setPlaceOfSupply("");
      await openInvoice(sale.id);
    } catch (error) {
      setMessage((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="page pos-page">
      <div className="page-title">
        <div>
          <span>FAST COUNTER</span>
          <h1>Sales & billing</h1>
          <p>
            GST-ready billing, printable invoices, credit notes and FEFO stock.
          </p>
        </div>
        <div className="title-actions">
          <button
            className={mode === "counter" ? "primary" : "secondary"}
            onClick={() => setMode("counter")}
          >
            <ShoppingCart size={18} />
            New sale
          </button>
          <button
            className={mode === "history" ? "primary" : "secondary"}
            onClick={() => setMode("history")}
          >
            <History size={18} />
            Sales history
          </button>
        </div>
      </div>
      {mode === "history" ? (
        <article className="panel sales-history">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Invoice</th>
                  <th>Customer</th>
                  <th>Date</th>
                  <th>Payment</th>
                  <th>Status</th>
                  <th className="right">Total</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {sales.map((sale) => (
                  <tr key={sale.id}>
                    <td>
                      <b className="invoice">{sale.invoiceNumber}</b>
                    </td>
                    <td>{sale.customerName || "Walk-in"}</td>
                    <td>{new Date(sale.createdAt).toLocaleString("en-IN")}</td>
                    <td>{sale.paymentMethod}</td>
                    <td>
                      <span
                        className={`status ${sale.status === "COMPLETED" ? "active" : "inactive"}`}
                      >
                        {sale.status.replaceAll("_", " ")}
                      </span>
                    </td>
                    <td className="right">
                      <b>{money.format(Number(sale.total))}</b>
                    </td>
                    <td>
                      <button
                        className="mini-action"
                        onClick={() => openInvoice(sale.id)}
                      >
                        View / print
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </article>
      ) : (
        <div className="pos-grid">
          <article className="panel product-picker">
            <div className="pos-search">
              <Search />
              <input
                autoFocus
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Scan barcode or type medicine name…"
              />
            </div>
            <div className="product-results">
              {results.map((product) => (
                <button key={product.id} onClick={() => add(product)}>
                  <div>
                    <b>
                      {product.name} {product.strength}
                    </b>
                    <span>
                      {product.sku} · Schedule {product.drugSchedule} ·{" "}
                      {product.stock} in stock
                    </span>
                  </div>
                  <strong>{money.format(product.price)}</strong>
                  <Plus />
                </button>
              ))}
            </div>
            <div className="cart-list">
              {!cart.length ? (
                <div className="empty">
                  <ShoppingCart />
                  <span>Your bill is empty</span>
                  <small>Search a medicine above to begin</small>
                </div>
              ) : (
                cart.map((item) => (
                  <div className="cart-row" key={item.id}>
                    <div>
                      <b>
                        {item.name} {item.strength}
                      </b>
                      <span>
                        {money.format(item.price)} · GST {item.taxRate}%
                      </span>
                    </div>
                    <div className="qty">
                      <button onClick={() => qty(item.id, item.quantity - 1)}>
                        <Minus />
                      </button>
                      <input
                        type="number"
                        value={item.quantity}
                        onChange={(e) => qty(item.id, Number(e.target.value))}
                      />
                      <button onClick={() => qty(item.id, item.quantity + 1)}>
                        <Plus />
                      </button>
                    </div>
                    <strong>
                      {money.format(lineAmount(item, item.quantity))}
                    </strong>
                    <button
                      className="remove"
                      onClick={() =>
                        setCart((current) =>
                          current.filter((entry) => entry.id !== item.id),
                        )
                      }
                    >
                      <Trash2 />
                    </button>
                  </div>
                ))
              )}
            </div>
          </article>
          <aside className="panel checkout">
            <h2>Bill summary</h2>
            <label>
              Customer name {scheduled && "*"}
              <input
                required={scheduled}
                value={customer}
                onChange={(e) => setCustomer(e.target.value)}
                placeholder="Walk-in customer"
              />
            </label>
            <details className="gst-details">
              <summary>GST / customer details</summary>
              <label>
                Customer address
                <input
                  value={customerAddress}
                  onChange={(e) => setCustomerAddress(e.target.value)}
                />
              </label>
              <label>
                Customer GSTIN
                <input
                  maxLength={15}
                  value={customerGstin}
                  onChange={(e) =>
                    setCustomerGstin(e.target.value.toUpperCase())
                  }
                  placeholder="Optional 15-digit GSTIN"
                />
              </label>
              <label>
                Place of supply
                <input
                  value={placeOfSupply}
                  onChange={(e) => setPlaceOfSupply(e.target.value)}
                  placeholder="Defaults to shop state"
                />
              </label>
            </details>
            {scheduled && (
              <div className="rx-box">
                <b>Prescription details required</b>
                <label>
                  Patient address
                  <input
                    value={rx.patientAddress}
                    onChange={(e) =>
                      setRx({ ...rx, patientAddress: e.target.value })
                    }
                  />
                </label>
                <label>
                  Prescriber name
                  <input
                    value={rx.prescriberName}
                    onChange={(e) =>
                      setRx({ ...rx, prescriberName: e.target.value })
                    }
                  />
                </label>
                <label>
                  Prescriber address
                  <input
                    value={rx.prescriberAddress}
                    onChange={(e) =>
                      setRx({ ...rx, prescriberAddress: e.target.value })
                    }
                  />
                </label>
                <label>
                  Prescription number
                  <input
                    value={rx.prescriptionNumber}
                    onChange={(e) =>
                      setRx({ ...rx, prescriptionNumber: e.target.value })
                    }
                  />
                </label>
              </div>
            )}
            <div className="totals">
              <span>
                Subtotal <b>{money.format(subtotal)}</b>
              </span>
              <span>
                GST <b>{money.format(tax)}</b>
              </span>
              <label>
                Discount{" "}
                <input
                  type="number"
                  min="0"
                  max={subtotal}
                  value={discount}
                  onChange={(e) =>
                    setDiscount(
                      Math.min(subtotal, Math.max(0, Number(e.target.value))),
                    )
                  }
                />
              </label>
              <strong>
                Total <b>{money.format(total)}</b>
              </strong>
            </div>
            <label>
              Payment method
              <select
                value={payment}
                onChange={(e) => setPayment(e.target.value)}
              >
                <option>CASH</option>
                <option>UPI</option>
                <option>CARD</option>
                <option>CREDIT</option>
              </select>
            </label>
            {message && (
              <div className="checkout-message">
                <CheckCircle2 />
                {message}
              </div>
            )}
            <button
              className="auth-submit"
              disabled={
                !cart.length ||
                busy ||
                (scheduled &&
                  (!customer ||
                    !rx.patientAddress ||
                    !rx.prescriberName ||
                    !rx.prescriberAddress))
              }
              onClick={checkout}
            >
              {busy ? "Processing…" : `Complete sale · ${money.format(total)}`}
            </button>
            <small className="safe-stock">
              Expired stock and over-selling are blocked automatically.
            </small>
          </aside>
        </div>
      )}
      {invoice && !returning && (
        <Invoice
          data={invoice}
          close={() => setInvoice(undefined)}
          startReturn={() => setReturning(true)}
        />
      )}
      {invoice && returning && (
        <ReturnDialog
          data={invoice}
          close={() => setReturning(false)}
          completed={async (text) => {
            setMessage(text);
            setReturning(false);
            setInvoice(await getInvoice(invoice.sale.id));
            setSales(await getSales());
          }}
        />
      )}
    </section>
  );
}
