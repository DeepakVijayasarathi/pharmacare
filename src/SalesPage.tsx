import { useEffect, useMemo, useRef, useState } from "react";
import {
  BookmarkPlus,
  CheckCircle2,
  CircleDollarSign,
  History,
  Keyboard,
  Minus,
  Plus,
  Printer,
  RotateCcw,
  Search,
  ShoppingCart,
  Trash2,
  UserRoundCheck,
  WalletCards,
  X,
  Zap,
} from "lucide-react";
import {
  billingSearch,
  createSale,
  createSaleReturn,
  getCustomers,
  getInvoice,
  getSales,
  type CustomerAccount,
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
type CartItem = Product & { quantity: number };
type HeldCart = {
  id: string;
  label: string;
  items: CartItem[];
  discount: number;
  createdAt: string;
};

const HELD_CARTS_KEY = "pharmacare.pos.held-carts.v1";

function readHeldCarts(): HeldCart[] {
  try {
    const value = JSON.parse(localStorage.getItem(HELD_CARTS_KEY) || "[]");
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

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
          <button className="secondary" onClick={() => {
            const lines = sale.items.map((item: any) => `${item.medicine.name} x${item.quantity}`).join(", ");
            const text = `${profile?.name ?? "Pharmacy"} invoice ${sale.invoiceNumber}\n${lines}\nTotal: ${money.format(Number(sale.total))}\nThank you.`;
            window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
          }}>Share WhatsApp</button>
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
            {sale.payments?.length > 1 && (
              <span>
                {sale.payments.map((payment: any) => `${payment.method} ${money.format(Number(payment.amount))}`).join(" · ")}
              </span>
            )}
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
  const [cart, setCart] = useState<CartItem[]>([]);
  const [heldCarts, setHeldCarts] = useState<HeldCart[]>(readHeldCarts);
  const [discount, setDiscount] = useState(0);
  const [payment, setPayment] = useState("CASH");
  const [splitPayment, setSplitPayment] = useState(false);
  const [splitAmounts, setSplitAmounts] = useState({ CASH: 0, UPI: 0, CARD: 0, CREDIT: 0 });
  const [cashTendered, setCashTendered] = useState(0);
  const [customer, setCustomer] = useState("");
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerAccount>();
  const [customerMatches, setCustomerMatches] = useState<CustomerAccount[]>([]);
  const [customerAddress, setCustomerAddress] = useState("");
  const [customerGstin, setCustomerGstin] = useState("");
  const [placeOfSupply, setPlaceOfSupply] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [sales, setSales] = useState<any[]>([]);
  const [invoice, setInvoice] = useState<InvoiceData>();
  const [returning, setReturning] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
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
    if (customer.trim().length < 2 || selectedCustomer?.name === customer) {
      setCustomerMatches([]);
      return;
    }
    const timer = setTimeout(() => {
      getCustomers(customer).then(setCustomerMatches).catch(() => setCustomerMatches([]));
    }, 250);
    return () => clearTimeout(timer);
  }, [customer, selectedCustomer]);
  useEffect(() => {
    if (mode === "history")
      getSales()
        .then(setSales)
        .catch((e) => setMessage((e as Error).message));
  }, [mode]);
  useEffect(() => {
    localStorage.setItem(HELD_CARTS_KEY, JSON.stringify(heldCarts));
  }, [heldCarts]);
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
  const changeDue = payment === "CASH" ? Math.max(0, cashTendered - total) : 0;
  const splitTotal = Object.values(splitAmounts).reduce((sum, amount) => sum + amount, 0);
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
  function resetSale() {
    setCart([]);
    setDiscount(0);
    setCashTendered(0);
    setSplitPayment(false);
    setSplitAmounts({ CASH: 0, UPI: 0, CARD: 0, CREDIT: 0 });
    setCustomer("");
    setSelectedCustomer(undefined);
    setCustomerMatches([]);
    setCustomerAddress("");
    setCustomerGstin("");
    setPlaceOfSupply("");
    setRx({
      patientAddress: "",
      prescriberName: "",
      prescriberAddress: "",
      prescriptionNumber: "",
    });
    setQ("");
    searchRef.current?.focus();
  }
  function holdSale() {
    if (!cart.length) return;
    const next: HeldCart = {
      id: crypto.randomUUID(),
      label: customer.trim() || `Counter bill ${heldCarts.length + 1}`,
      items: cart,
      discount,
      createdAt: new Date().toISOString(),
    };
    setHeldCarts((current) => [next, ...current].slice(0, 12));
    resetSale();
    setMessage(`${next.label} held safely on this counter`);
  }
  function resumeSale(held: HeldCart) {
    if (cart.length && !window.confirm("Replace the current bill with this held bill?")) return;
    setCart(held.items);
    setDiscount(held.discount);
    setCustomer(held.label.startsWith("Counter bill") ? "" : held.label);
    setHeldCarts((current) => current.filter((entry) => entry.id !== held.id));
    setMode("counter");
    setMessage(`${held.label} resumed`);
    searchRef.current?.focus();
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
        customerId: selectedCustomer?.id,
        customerName: customer || undefined,
        customerAddress: customerAddress || undefined,
        customerGstin: customerGstin || undefined,
        placeOfSupply: placeOfSupply || undefined,
        discount,
        paymentMethod: splitPayment ? undefined : payment,
        payments: splitPayment
          ? Object.entries(splitAmounts)
              .filter(([, amount]) => amount > 0)
              .map(([method, amount]) => ({ method, amount }))
          : undefined,
        prescription: scheduled ? { patientName: customer, ...rx } : undefined,
        items: cart.map((item) => ({
          medicineId: item.id,
          quantity: item.quantity,
        })),
      });
      setMessage(`Invoice ${sale.invoiceNumber} completed`);
      resetSale();
      await openInvoice(sale.id);
    } catch (error) {
      setMessage((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    function shortcuts(event: KeyboardEvent) {
      if (event.key === "F2") {
        event.preventDefault();
        searchRef.current?.focus();
      }
      if (event.key === "F4" && mode === "counter") {
        event.preventDefault();
        holdSale();
      }
      if (event.key === "F8" && mode === "counter" && cart.length && !busy) {
        event.preventDefault();
        void checkout();
      }
      if (event.key === "Escape") {
        setQ("");
        searchRef.current?.focus();
      }
    }
    window.addEventListener("keydown", shortcuts);
    return () => window.removeEventListener("keydown", shortcuts);
  });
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
          {mode === "counter" && cart.length > 0 && (
            <button className="secondary" onClick={holdSale}>
              <BookmarkPlus size={18} />
              Hold bill
            </button>
          )}
          {(mode === "history" || cart.length > 0) && (
            <button
              className="primary"
              onClick={() => {
                if (cart.length && !window.confirm("Start a new bill and clear the current one?")) return;
                resetSale();
                setMode("counter");
              }}
            >
              <ShoppingCart size={18} />
              {cart.length ? "New bill" : "New sale"}
            </button>
          )}
          {mode === "counter" && (
            <button className="secondary" onClick={() => setMode("history")}>
              <History size={18} />
              Sales history
            </button>
          )}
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
        <>
        <div className="pos-command-bar">
          <div><Zap size={16} /><b>Quick counter</b><span>Barcode scanner ready</span></div>
          <div className="shortcut-list"><span><kbd>F2</kbd> Search</span><span><kbd>F4</kbd> Hold</span><span><kbd>F8</kbd> Pay</span><span><kbd>Esc</kbd> Reset scan</span></div>
        </div>
        {heldCarts.length > 0 && (
          <article className="held-carts" aria-label="Held bills">
            <div className="held-heading"><BookmarkPlus size={17} /><b>{heldCarts.length} held {heldCarts.length === 1 ? "bill" : "bills"}</b></div>
            <div className="held-list">
              {heldCarts.map((held) => (
                <div key={held.id} className="held-card">
                  <div><b>{held.label}</b><span>{held.items.length} items · {new Date(held.createdAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</span></div>
                  <button className="mini-action" onClick={() => resumeSale(held)}>Resume</button>
                  <button className="icon-btn danger" aria-label={`Delete ${held.label}`} onClick={() => setHeldCarts((current) => current.filter((entry) => entry.id !== held.id))}><Trash2 size={16} /></button>
                </div>
              ))}
            </div>
          </article>
        )}
        <div className="pos-grid">
          <article className="panel product-picker">
            <div className="pos-search">
              <Search />
              <input
                ref={searchRef}
                autoFocus
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && results.length) {
                    event.preventDefault();
                    add(results[0]);
                  }
                }}
                placeholder="Scan barcode or type medicine name…"
              />
              <kbd>Enter</kbd>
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
            {!!cart.length && (
              <div className="cart-footer">
                <span>{cart.reduce((sum, item) => sum + item.quantity, 0)} units in this bill</span>
                <button className="text-danger" onClick={() => window.confirm("Clear this bill?") && resetSale()}>Clear bill</button>
              </div>
            )}
          </article>
          <aside className="panel checkout">
            <div className="checkout-heading"><div><CircleDollarSign /><span><small>AMOUNT DUE</small><b>{money.format(total)}</b></span></div><span className="live-pill">LIVE</span></div>
            <label>
              Customer name {scheduled && "*"}
              <input
                required={scheduled}
                value={customer}
                onChange={(e) => {
                  setCustomer(e.target.value);
                  if (selectedCustomer?.name !== e.target.value) setSelectedCustomer(undefined);
                }}
                placeholder="Walk-in customer"
              />
            </label>
            {customerMatches.length > 0 && (
              <div className="customer-matches">
                {customerMatches.map((account) => (
                  <button key={account.id} type="button" onClick={() => {
                    setSelectedCustomer(account);
                    setCustomer(account.name);
                    setCustomerAddress(account.address || "");
                    setCustomerGstin(account.gstin || "");
                    setCustomerMatches([]);
                  }}>
                    <span><b>{account.name}</b><small>{account.phone}</small></span>
                    <span><small>Balance</small><b>{money.format(account.balance)}</b></span>
                  </button>
                ))}
              </div>
            )}
            {selectedCustomer && (
              <div className="selected-customer"><UserRoundCheck size={17} /><span><b>{selectedCustomer.name}</b><small>Credit available {money.format(Math.max(0, selectedCustomer.creditLimit - selectedCustomer.balance))}</small></span><button type="button" onClick={() => { setSelectedCustomer(undefined); setCustomer(""); }}>Change</button></div>
            )}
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
              <div className="discount-presets" aria-label="Quick discount">
                {[0, 5, 10].map((percent) => (
                  <button key={percent} type="button" onClick={() => setDiscount(Number((subtotal * percent / 100).toFixed(2)))}>
                    {percent === 0 ? "No discount" : `${percent}%`}
                  </button>
                ))}
              </div>
              <strong>
                Total <b>{money.format(total)}</b>
              </strong>
            </div>
            <label>
              Payment method
              <select
                value={payment}
                onChange={(e) => setPayment(e.target.value)}
                disabled={splitPayment}
              >
                <option>CASH</option>
                <option>UPI</option>
                <option>CARD</option>
                <option>CREDIT</option>
              </select>
            </label>
            <label className="split-toggle">
              <input type="checkbox" checked={splitPayment} onChange={(event) => {
                setSplitPayment(event.target.checked);
                setSplitAmounts({ CASH: 0, UPI: 0, CARD: 0, CREDIT: 0 });
              }} />
              <span><WalletCards size={17} /><b>Split payment</b><small>Combine cash, UPI, card or customer credit</small></span>
            </label>
            {splitPayment && total > 0 && (
              <div className="split-payment-grid">
                {(["CASH", "UPI", "CARD", "CREDIT"] as const).map((method) => (
                  <label key={method} className={method === "CREDIT" && !selectedCustomer ? "disabled" : ""}>
                    <span>{method}</span>
                    <input type="number" min="0" max={total} step="0.01" disabled={method === "CREDIT" && !selectedCustomer} value={splitAmounts[method] || ""} onChange={(event) => setSplitAmounts({ ...splitAmounts, [method]: Math.max(0, Number(event.target.value)) })} placeholder="0.00" />
                    <button type="button" onClick={() => setSplitAmounts({ ...splitAmounts, [method]: Number(Math.max(0, total - (splitTotal - splitAmounts[method])).toFixed(2)) })} disabled={method === "CREDIT" && !selectedCustomer}>Fill balance</button>
                  </label>
                ))}
                <div className={Math.abs(splitTotal - total) <= 0.01 ? "split-balance ok" : "split-balance"}><span>{Math.abs(splitTotal - total) <= 0.01 ? "Fully allocated" : "Remaining"}</span><b>{money.format(Math.max(0, total - splitTotal))}</b></div>
              </div>
            )}
            {!splitPayment && payment === "CASH" && total > 0 && (
              <div className="cash-tender">
                <div className="cash-head"><span>Cash received</span><b>{cashTendered ? money.format(cashTendered) : "Enter amount"}</b></div>
                <input type="number" min="0" step="1" value={cashTendered || ""} onChange={(event) => setCashTendered(Math.max(0, Number(event.target.value)))} placeholder={total.toFixed(2)} />
                <div className="cash-presets">
                  {[total, Math.ceil(total / 100) * 100, Math.ceil(total / 500) * 500]
                    .filter((value, index, values) => values.indexOf(value) === index)
                    .map((value) => <button type="button" key={value} onClick={() => setCashTendered(value)}>{value === total ? "Exact" : money.format(value)}</button>)}
                </div>
                {cashTendered > 0 && <div className={cashTendered >= total ? "change-due ok" : "change-due short"}><span>{cashTendered >= total ? "Change due" : "Amount short"}</span><b>{money.format(cashTendered >= total ? changeDue : total - cashTendered)}</b></div>}
              </div>
            )}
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
                (splitPayment && Math.abs(splitTotal - total) > 0.01) ||
                (!splitPayment && payment === "CREDIT" && !selectedCustomer) ||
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
        </>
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
