import { useEffect, useState } from "react";
import { CreditCard, Plus, Search, UserRound, WalletCards, X } from "lucide-react";
import {
  createCustomer,
  getCustomers,
  recordCustomerPayment,
  type CustomerAccount,
} from "./api";

const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });

export function CustomersPage() {
  const [customers, setCustomers] = useState<CustomerAccount[]>([]);
  const [search, setSearch] = useState("");
  const [creating, setCreating] = useState(false);
  const [collecting, setCollecting] = useState<CustomerAccount>();
  const [message, setMessage] = useState("");
  const [form, setForm] = useState({ name: "", phone: "", email: "", address: "", gstin: "", creditLimit: 0 });
  const [receipt, setReceipt] = useState({ amount: 0, method: "CASH", reference: "" });

  async function load(query = search) {
    try { setCustomers(await getCustomers(query)); }
    catch (error) { setMessage((error as Error).message); }
  }
  useEffect(() => { const timer = setTimeout(() => void load(search), 250); return () => clearTimeout(timer); }, [search]);

  async function saveCustomer() {
    try {
      await createCustomer(form);
      setCreating(false);
      setForm({ name: "", phone: "", email: "", address: "", gstin: "", creditLimit: 0 });
      setMessage("Customer account created");
      await load();
    } catch (error) { setMessage((error as Error).message); }
  }

  async function collectPayment() {
    if (!collecting) return;
    try {
      await recordCustomerPayment(collecting.id, receipt);
      setCollecting(undefined);
      setReceipt({ amount: 0, method: "CASH", reference: "" });
      setMessage("Customer payment recorded");
      await load();
    } catch (error) { setMessage((error as Error).message); }
  }

  return (
    <section className="page customers-page">
      <div className="page-title">
        <div><span>ACCOUNTS RECEIVABLE</span><h1>Customers & credit</h1><p>Customer accounts, credit limits and outstanding balance collection.</p></div>
        <button className="primary" onClick={() => setCreating(true)}><Plus size={18} />New customer</button>
      </div>
      <div className="customer-kpis">
        <article><UserRound /><span><small>Active customers</small><b>{customers.length}</b></span></article>
        <article><WalletCards /><span><small>Outstanding credit</small><b>{money.format(customers.reduce((sum, customer) => sum + customer.balance, 0))}</b></span></article>
        <article><CreditCard /><span><small>Available credit</small><b>{money.format(customers.reduce((sum, customer) => sum + Math.max(0, customer.creditLimit - customer.balance), 0))}</b></span></article>
      </div>
      <article className="panel">
        <div className="data-toolbar"><div className="search"><Search size={18} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search customer or phone…" /></div></div>
        {message && <div className="checkout-message">{message}</div>}
        <div className="table-wrap"><table><thead><tr><th>Customer</th><th>Contact</th><th>Credit limit</th><th>Outstanding</th><th>Available</th><th /></tr></thead><tbody>
          {!customers.length ? <tr><td colSpan={6}><div className="empty"><UserRound /><span>No customers found</span></div></td></tr> : customers.map((customer) => <tr key={customer.id}>
            <td><b>{customer.name}</b><small className="table-sub">{customer.gstin ? `GSTIN ${customer.gstin}` : "Retail customer"}</small></td>
            <td>{customer.phone}<small className="table-sub">{customer.email}</small></td>
            <td>{money.format(customer.creditLimit)}</td><td><b className={customer.balance ? "due-text" : "paid-text"}>{money.format(customer.balance)}</b></td>
            <td>{money.format(Math.max(0, customer.creditLimit - customer.balance))}</td>
            <td><button className="mini-action" disabled={!customer.balance} onClick={() => { setCollecting(customer); setReceipt({ ...receipt, amount: customer.balance }); }}>Collect payment</button></td>
          </tr>)}</tbody></table></div>
      </article>
      {creating && <div className="modal-backdrop"><div className="modal customer-modal"><div className="modal-head"><div><span className="eyebrow">CUSTOMER MASTER</span><h2>Create customer account</h2><p>Required for credit sales and account statements.</p></div><button onClick={() => setCreating(false)}><X /></button></div><div className="form-body customer-form">
        <label>Name<input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label><label>Phone<input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></label><label>Email<input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label><label>Credit limit<input type="number" min="0" value={form.creditLimit} onChange={(e) => setForm({ ...form, creditLimit: Number(e.target.value) })} /></label><label className="wide">Address<textarea value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></label><label className="wide">GSTIN<input maxLength={15} value={form.gstin} onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })} /></label>
      </div><div className="modal-actions"><button className="secondary" onClick={() => setCreating(false)}>Cancel</button><button className="primary" disabled={!form.name.trim() || form.phone.length < 7} onClick={saveCustomer}>Create account</button></div></div></div>}
      {collecting && <div className="modal-backdrop"><div className="modal customer-modal"><div className="modal-head"><div><span className="eyebrow">PAYMENT RECEIPT</span><h2>Collect from {collecting.name}</h2><p>Outstanding {money.format(collecting.balance)}</p></div><button onClick={() => setCollecting(undefined)}><X /></button></div><div className="form-body customer-form"><label>Amount<input type="number" min="0.01" max={collecting.balance} value={receipt.amount} onChange={(e) => setReceipt({ ...receipt, amount: Number(e.target.value) })} /></label><label>Method<select value={receipt.method} onChange={(e) => setReceipt({ ...receipt, method: e.target.value })}><option>CASH</option><option>UPI</option><option>CARD</option></select></label><label className="wide">Reference<input value={receipt.reference} onChange={(e) => setReceipt({ ...receipt, reference: e.target.value })} placeholder="UPI reference or receipt note" /></label></div><div className="modal-actions"><button className="secondary" onClick={() => setCollecting(undefined)}>Cancel</button><button className="primary" disabled={receipt.amount <= 0 || receipt.amount > collecting.balance} onClick={collectPayment}>Record payment</button></div></div></div>}
    </section>
  );
}
