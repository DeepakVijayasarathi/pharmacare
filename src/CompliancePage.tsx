import { useEffect, useState } from "react";
import { CheckCircle2, FileCheck2, ShieldCheck } from "lucide-react";
import {
  getComplianceProfile,
  getH1Register,
  saveComplianceProfile,
} from "./api";

const empty = {
  name: "",
  address: "",
  phone: "",
  state: "",
  stateCode: "",
  gstin: "",
  drugLicense20: "",
  drugLicense21: "",
  registeredPharmacist: "",
  pharmacistRegistration: "",
  invoicePrefix: "INV",
};
export function CompliancePage() {
  const [form, setForm] = useState<Record<string, string>>(empty);
  const [register, setRegister] = useState<any[]>([]);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    getComplianceProfile().then(
      (profile) => profile && setForm({ ...empty, ...profile }),
    );
    getH1Register()
      .then(setRegister)
      .catch(() => setRegister([]));
  }, []);
  const set = (key: string, value: string) =>
    setForm((current) => ({ ...current, [key]: value }));
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    try {
      await saveComplianceProfile(form);
      setSaved(true);
      setTimeout(() => setSaved(false), 1800);
    } catch (err) {
      setError((err as Error).message);
    }
  }
  return (
    <section className="page">
      <div className="page-title">
        <div>
          <span>INDIA COMPLIANCE</span>
          <h1>Compliance centre</h1>
          <p>
            Configure licence, GST and pharmacist details used by billing
            controls.
          </p>
        </div>
      </div>
      <div className="compliance-grid">
        <form className="panel compliance-form" onSubmit={save}>
          <div className="compliance-title">
            <ShieldCheck />
            <div>
              <h2>Shop & licence profile</h2>
              <p>Required for compliant invoices and internal registers.</p>
            </div>
          </div>
          <div className="form-grid">
            <label>
              <span>Legal shop name *</span>
              <input
                required
                value={form.name}
                onChange={(e) => set("name", e.target.value)}
              />
            </label>
            <label>
              <span>Phone</span>
              <input
                value={form.phone}
                onChange={(e) => set("phone", e.target.value)}
              />
            </label>
            <label className="wide">
              <span>Registered address *</span>
              <textarea
                required
                value={form.address}
                onChange={(e) => set("address", e.target.value)}
              />
            </label>
            <label>
              <span>State *</span>
              <input
                required
                value={form.state}
                onChange={(e) => set("state", e.target.value)}
              />
            </label>
            <label>
              <span>State code *</span>
              <input
                required
                maxLength={2}
                value={form.stateCode}
                onChange={(e) => set("stateCode", e.target.value)}
                placeholder="27"
              />
            </label>
            <label>
              <span>GSTIN</span>
              <input
                maxLength={15}
                value={form.gstin}
                onChange={(e) => set("gstin", e.target.value.toUpperCase())}
              />
            </label>
            <label>
              <span>Invoice prefix</span>
              <input
                maxLength={3}
                value={form.invoicePrefix}
                onChange={(e) =>
                  set("invoicePrefix", e.target.value.toUpperCase())
                }
              />
            </label>
            <label>
              <span>Drug licence Form 20</span>
              <input
                value={form.drugLicense20}
                onChange={(e) => set("drugLicense20", e.target.value)}
              />
            </label>
            <label>
              <span>Drug licence Form 21</span>
              <input
                value={form.drugLicense21}
                onChange={(e) => set("drugLicense21", e.target.value)}
              />
            </label>
            <label>
              <span>Registered pharmacist *</span>
              <input
                required
                value={form.registeredPharmacist}
                onChange={(e) => set("registeredPharmacist", e.target.value)}
              />
            </label>
            <label>
              <span>Registration number *</span>
              <input
                required
                value={form.pharmacistRegistration}
                onChange={(e) => set("pharmacistRegistration", e.target.value)}
              />
            </label>
          </div>
          {error && <div className="form-error">{error}</div>}
          <button className="primary">
            {saved ? (
              <>
                <CheckCircle2 />
                Saved
              </>
            ) : (
              "Save compliance profile"
            )}
          </button>
        </form>
        <article className="panel compliance-status">
          <h2>Compliance readiness</h2>
          {[
            ["Shop identity", form.name && form.address],
            ["State & place of supply", form.state && form.stateCode],
            [
              "Registered pharmacist",
              form.registeredPharmacist && form.pharmacistRegistration,
            ],
            ["Retail drug licences", form.drugLicense20 || form.drugLicense21],
            ["GST invoice identity", form.gstin],
          ].map(([label, ready]) => (
            <div key={String(label)} className={ready ? "ready" : ""}>
              <FileCheck2 />
              <span>
                <b>{label}</b>
                <small>{ready ? "Configured" : "Needs attention"}</small>
              </span>
            </div>
          ))}
          <p className="compliance-note">
            This checklist assists recordkeeping. Confirm licence conditions and
            state-specific requirements with the licensing authority and your
            tax professional.
          </p>
        </article>
      </div>
      <article className="panel register-panel">
        <div className="panel-head">
          <div>
            <h2>Schedule H1 / X register</h2>
            <p>Prescription-linked supply records retained by the system.</p>
          </div>
          <span>{register.length} entries</span>
        </div>
        {!register.length ? (
          <div className="empty">
            <FileCheck2 />
            <span>No controlled-drug supplies recorded</span>
          </div>
        ) : (
          register.map((entry) => (
            <div className="register-row" key={entry.id}>
              <b>{entry.patientName}</b>
              <span>
                {entry.prescriberName} ·{" "}
                {new Date(entry.createdAt).toLocaleDateString("en-IN")}
              </span>
              <strong>{entry.sale.invoiceNumber}</strong>
            </div>
          ))
        )}
      </article>
    </section>
  );
}
