import { useEffect, useState } from "react";
import {
  Activity,
  Bell,
  Boxes,
  ChevronDown,
  CircleDollarSign,
  ClipboardList,
  ContactRound,
  LayoutDashboard,
  Menu,
  PackagePlus,
  Pill,
  Search,
  ScrollText,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Truck,
  Users,
  X,
} from "lucide-react";
import {
  changePassword,
  getAuthStatus,
  getComplianceProfile,
  getCurrentUser,
  getDashboard,
  getSystemReadiness,
  logout,
  type SessionUser,
} from "./api";
import type { DashboardData } from "./types";
import { MedicinesPage } from "./MedicinesPage";
import { AuthPage } from "./AuthPage";
import { SalesPage } from "./SalesPage";
import { OperationsPage, ReportsPage } from "./OperationsPage";
import { CompliancePage } from "./CompliancePage";
import { CustomersPage } from "./CustomersPage";

const nav = [
  [LayoutDashboard, "Dashboard"],
  [Pill, "Medicines"],
  [Boxes, "Inventory"],
  [ShoppingCart, "Sales & Billing"],
  [PackagePlus, "Purchases"],
  [Truck, "Suppliers"],
  [ContactRound, "Customers"],
  [ClipboardList, "Reports"],
  [ShieldCheck, "Compliance"],
  [Users, "Users"],
  [ScrollText, "Audit Logs"],
] as const;

const money = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

function StatCard({
  label,
  value,
  icon: Icon,
  tone,
  note,
}: {
  label: string;
  value: string | number;
  icon: typeof Pill;
  tone: string;
  note: string;
}) {
  return (
    <article className="stat-card">
      <div className={`stat-icon ${tone}`}>
        <Icon size={22} />
      </div>
      <div>
        <p>{label}</p>
        <strong>{value}</strong>
        <span>{note}</span>
      </div>
    </article>
  );
}

function Empty({ children }: { children: string }) {
  return (
    <div className="empty">
      <Activity size={24} />
      <span>{children}</span>
    </div>
  );
}

function SettingsPage({
  canManage,
  isSuperAdmin,
  openCompliance,
}: {
  canManage: boolean;
  isSuperAdmin: boolean;
  openCompliance: () => void;
}) {
  const [profile, setProfile] = useState<Record<string, string> | null>(null);
  const [readiness, setReadiness] = useState<any>();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [passwordMessage, setPasswordMessage] = useState("");
  useEffect(() => {
    getComplianceProfile()
      .then(setProfile)
      .catch(() => setProfile(null));
    if (isSuperAdmin)
      getSystemReadiness()
        .then(setReadiness)
        .catch(() => setReadiness(undefined));
  }, [isSuperAdmin]);
  return (
    <section className="page">
      <div className="page-title">
        <div>
          <span>MASTER CONFIGURATION</span>
          <h1>Settings</h1>
          <p>
            One authoritative shop profile, system health and account security.
          </p>
        </div>
      </div>
      <div className="settings-grid">
        <article className="panel settings-card">
          <h2>Shop configuration</h2>
          <label>
            Legal shop name
            <input readOnly value={profile?.name ?? "Not configured"} />
          </label>
          <label>
            Phone number
            <input readOnly value={profile?.phone ?? "Not configured"} />
          </label>
          <label>
            State / GSTIN
            <input
              readOnly
              value={
                [profile?.state, profile?.gstin].filter(Boolean).join(" · ") ||
                "Not configured"
              }
            />
          </label>
          <label>
            Currency
            <select disabled>
              <option>Indian Rupee (INR)</option>
            </select>
          </label>
          {canManage ? (
            <button className="primary" onClick={openCompliance}>
              Manage compliance profile
            </button>
          ) : (
            <small>
              Ask an administrator to update the registered shop profile.
            </small>
          )}
        </article>
        <article className="panel settings-card">
          <h2>Change password</h2>
          <label>
            Current password
            <input
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
            />
          </label>
          <label>
            New strong password
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="10+ characters, uppercase, number, symbol"
            />
          </label>
          {passwordMessage && (
            <div className="form-error">{passwordMessage}</div>
          )}
          <button
            className="primary"
            disabled={!currentPassword || newPassword.length < 10}
            onClick={async () => {
              try {
                await changePassword(currentPassword, newPassword);
                setPasswordMessage(
                  "Password changed. Other sessions were signed out.",
                );
                setCurrentPassword("");
                setNewPassword("");
              } catch (error) {
                setPasswordMessage((error as Error).message);
              }
            }}
          >
            Update password
          </button>
        </article>
        {isSuperAdmin && (
          <article className="panel settings-card readiness-card">
            <h2>Operations readiness</h2>
            <div
              className={`readiness-badge ${readiness?.status === "ready" ? "ready" : "warning"}`}
            >
              {readiness?.status === "ready"
                ? "Ready to operate"
                : "Needs attention"}
            </div>
            <div className="readiness-facts">
              <span>
                Database <b>{readiness?.database ?? "Checking…"}</b>
              </span>
              <span>
                Environment <b>{readiness?.environment ?? "—"}</b>
              </span>
              <span>
                Active users <b>{readiness?.activeUsers ?? "—"}</b>
              </span>
              <span>
                Super Admins <b>{readiness?.activeSuperAdmins ?? "—"}</b>
              </span>
              <span>
                Latest backup{" "}
                <b>
                  {readiness?.backup
                    ? `${readiness.backup.ageHours}h ago`
                    : "Not found"}
                </b>
              </span>
            </div>
            {readiness?.warnings?.map((warning: string) => (
              <div className="readiness-warning" key={warning}>
                {warning}
              </div>
            ))}
          </article>
        )}
      </div>
    </section>
  );
}

export default function App() {
  const [data, setData] = useState<DashboardData>();
  const [error, setError] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [activePage, setActivePage] = useState<string>("Dashboard");
  const [user, setUser] = useState<SessionUser>();
  const [authLoading, setAuthLoading] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [globalSearch, setGlobalSearch] = useState("");

  useEffect(() => {
    Promise.all([getAuthStatus(), getCurrentUser().catch(() => null)])
      .then(([status, session]) => {
        setNeedsSetup(status.needsSetup);
        if (session) setUser(session.user);
      })
      .finally(() => setAuthLoading(false));
  }, []);
  useEffect(() => {
    if (user)
      getDashboard()
        .then(setData)
        .catch((e: Error) => setError(e.message));
  }, [user]);
  const maxRevenue = Math.max(
    ...(data?.revenueTrend.map((day) => day.revenue) ?? [1]),
    1,
  );

  if (authLoading)
    return (
      <div className="app-loading">
        <div className="brand-mark">
          <Pill />
        </div>
        <span>Opening your secure workspace…</span>
      </div>
    );
  if (!user)
    return (
      <AuthPage
        needsSetup={needsSetup}
        onAuthenticated={(nextUser) => {
          setUser(nextUser);
          setNeedsSetup(false);
        }}
      />
    );

  return (
    <div className="app-shell">
      <aside className={menuOpen ? "sidebar open" : "sidebar"}>
        <div className="brand">
          <div className="brand-mark">
            <Pill size={24} />
          </div>
          <div>
            <b>PharmaCare</b>
            <span>Management Suite</span>
          </div>
          <button
            className="close-menu"
            onClick={() => setMenuOpen(false)}
            aria-label="Close menu"
          >
            <X />
          </button>
        </div>
        <nav>
          {nav
            .filter(
              ([, label]) =>
                user.role !== "PHARMACIST" ||
                !["Users", "Compliance", "Audit Logs"].includes(label),
            )
            .map(([Icon, label]) => (
              <button
                className={activePage === label ? "active" : ""}
                key={label}
                onClick={() => {
                  setActivePage(label);
                  setMenuOpen(false);
                }}
              >
                <Icon size={19} />
                <span>{label}</span>
                {label === "Inventory" && data?.summary.lowStockCount ? (
                  <em>{data.summary.lowStockCount}</em>
                ) : null}
              </button>
            ))}
        </nav>
        <div className="sidebar-foot">
          <button
            onClick={() => {
              setActivePage("Settings");
              setMenuOpen(false);
            }}
          >
            <Settings size={19} />
            Settings
          </button>
          <button
            onClick={async () => {
              await logout();
              setUser(undefined);
            }}
          >
            <X size={19} />
            Sign out
          </button>
          <div className="help">
            <b>Need help?</b>
            <span>View shortcuts and workflow tips</span>
            <button onClick={() => setHelpOpen(true)}>Get support</button>
          </div>
        </div>
      </aside>
      {menuOpen && (
        <button
          className="backdrop"
          onClick={() => setMenuOpen(false)}
          aria-label="Close navigation"
        />
      )}

      <main>
        <header>
          <button
            className="menu-btn"
            onClick={() => setMenuOpen(true)}
            aria-label="Open menu"
          >
            <Menu />
          </button>
          <form
            className="search"
            onSubmit={(e) => {
              e.preventDefault();
              if (globalSearch.trim()) setActivePage("Medicines");
            }}
          >
            <Search size={19} />
            <input
              aria-label="Search"
              value={globalSearch}
              onChange={(e) => setGlobalSearch(e.target.value)}
              placeholder="Search medicines, invoices..."
            />
          </form>
          <div className="header-actions">
            <div className="popover-wrap">
              <button
                className="notification"
                aria-label="Notifications"
                onClick={() => {
                  setNotificationsOpen(!notificationsOpen);
                  setProfileOpen(false);
                }}
              >
                <Bell size={20} />
                <i />
              </button>
              {notificationsOpen && (
                <div className="header-popover">
                  <b>Stock alerts</b>
                  <button
                    onClick={() => {
                      setActivePage("Inventory");
                      setNotificationsOpen(false);
                    }}
                  >
                    {data?.summary.lowStockCount ?? 0} low-stock medicines
                  </button>
                  <button
                    onClick={() => {
                      setActivePage("Inventory");
                      setNotificationsOpen(false);
                    }}
                  >
                    {data?.summary.expiredCount ?? 0} expired batches
                  </button>
                </div>
              )}
            </div>
            <div className="popover-wrap">
              <button
                className="profile profile-button"
                onClick={() => {
                  setProfileOpen(!profileOpen);
                  setNotificationsOpen(false);
                }}
              >
                <div>
                  {user.name
                    .split(" ")
                    .map((part) => part[0])
                    .join("")
                    .slice(0, 2)
                    .toUpperCase()}
                </div>
                <span>
                  <b>{user.name}</b>
                  <small>
                    {user.role === "SUPERADMIN"
                      ? "Super Admin"
                      : user.role === "ADMIN"
                        ? "Administrator"
                        : "Pharmacist"}
                  </small>
                </span>
                <ChevronDown size={16} />
              </button>
              {profileOpen && (
                <div className="header-popover profile-menu">
                  <button
                    onClick={() => {
                      setActivePage("Settings");
                      setProfileOpen(false);
                    }}
                  >
                    Account settings
                  </button>
                  <button
                    onClick={async () => {
                      await logout();
                      setUser(undefined);
                    }}
                  >
                    Sign out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {activePage === "Medicines" ? (
          <MedicinesPage />
        ) : activePage === "Sales & Billing" ? (
          <SalesPage />
        ) : activePage === "Reports" ? (
          <ReportsPage />
        ) : activePage === "Compliance" ? (
          <CompliancePage />
        ) : activePage === "Customers" ? (
          <CustomersPage />
        ) : activePage === "Settings" ? (
          <SettingsPage
            canManage={user.role !== "PHARMACIST"}
            isSuperAdmin={user.role === "SUPERADMIN"}
            openCompliance={() => setActivePage("Compliance")}
          />
        ) : [
            "Inventory",
            "Purchases",
            "Suppliers",
            "Users",
            "Audit Logs",
          ].includes(activePage) ? (
          <OperationsPage
            type={activePage}
            canManage={user.role !== "PHARMACIST"}
            currentRole={user.role}
          />
        ) : (
          <section className="page">
            <div className="page-title">
              <div>
                <span>OVERVIEW</span>
                <h1>Good morning, {user.name.split(" ")[0]}</h1>
                <p>Here’s what’s happening at your pharmacy today.</p>
              </div>
              <button
                className="primary"
                onClick={() => setActivePage("Sales & Billing")}
              >
                <ShoppingCart size={18} />
                New sale
              </button>
            </div>
            {error && (
              <div className="error-banner">
                {error} Make sure the API server and database are running.
              </div>
            )}
            <div className="stats">
              <StatCard
                label="Total medicines"
                value={data?.summary.totalMedicines ?? "—"}
                icon={Pill}
                tone="teal"
                note="Active catalogue"
              />
              <StatCard
                label="Total sales"
                value={data?.summary.totalSales ?? "—"}
                icon={ShoppingCart}
                tone="blue"
                note="All-time invoices"
              />
              <StatCard
                label="Today's revenue"
                value={data ? money.format(data.summary.todayRevenue) : "—"}
                icon={CircleDollarSign}
                tone="violet"
                note="Since midnight"
              />
              <StatCard
                label="Low stock"
                value={data?.summary.lowStockCount ?? "—"}
                icon={Boxes}
                tone="amber"
                note="Needs attention"
              />
              <StatCard
                label="Expired batches"
                value={data?.summary.expiredCount ?? "—"}
                icon={Activity}
                tone="red"
                note="Blocked from sale"
              />
            </div>

            <div className="dashboard-grid">
              <article className="panel chart-panel">
                <div className="panel-head">
                  <div>
                    <h2>Revenue overview</h2>
                    <p>Sales performance over the last 7 days</p>
                  </div>
                  <button onClick={() => setActivePage("Reports")}>
                    Open reports
                  </button>
                </div>
                <div className="chart">
                  {(
                    data?.revenueTrend ??
                    Array.from({ length: 7 }, (_, i) => ({
                      date: new Date(
                        Date.now() - (6 - i) * 86400000,
                      ).toISOString(),
                      revenue: 0,
                    }))
                  ).map((day) => (
                    <div className="bar-wrap" key={day.date}>
                      <span>
                        {day.revenue ? money.format(day.revenue) : ""}
                      </span>
                      <div
                        className="bar"
                        style={{
                          height: `${Math.max(5, (day.revenue / maxRevenue) * 100)}%`,
                        }}
                      />
                      <small>
                        {new Date(day.date).toLocaleDateString("en-IN", {
                          weekday: "short",
                        })}
                      </small>
                    </div>
                  ))}
                </div>
              </article>
              <article className="panel alerts-panel">
                <div className="panel-head">
                  <div>
                    <h2>Expiry alerts</h2>
                    <p>Expiring within 30 days</p>
                  </div>
                  <button
                    className="link"
                    onClick={() => setActivePage("Inventory")}
                  >
                    View all
                  </button>
                </div>
                {!data?.expiringBatches.length ? (
                  <Empty>No batches approaching expiry</Empty>
                ) : (
                  <div className="alerts">
                    {data.expiringBatches.map((batch) => (
                      <div key={batch.id}>
                        <div className="medicine-badge">
                          <Pill size={18} />
                        </div>
                        <span>
                          <b>{batch.medicineName}</b>
                          <small>
                            Batch {batch.batchNumber} · {batch.quantity} units
                          </small>
                        </span>
                        <time>
                          {new Date(batch.expiryDate).toLocaleDateString(
                            "en-IN",
                            { day: "2-digit", month: "short" },
                          )}
                        </time>
                      </div>
                    ))}
                  </div>
                )}
              </article>
            </div>

            <article className="panel sales-panel">
              <div className="panel-head">
                <div>
                  <h2>Recent sales</h2>
                  <p>Latest billing activity</p>
                </div>
                <button
                  className="link"
                  onClick={() => setActivePage("Sales & Billing")}
                >
                  View all sales
                </button>
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Invoice</th>
                      <th>Customer</th>
                      <th>Items</th>
                      <th>Cashier</th>
                      <th>Date & time</th>
                      <th className="right">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {!data?.recentSales.length ? (
                      <tr>
                        <td colSpan={6}>
                          <Empty>No sales recorded yet</Empty>
                        </td>
                      </tr>
                    ) : (
                      data.recentSales.map((sale) => (
                        <tr key={sale.id}>
                          <td>
                            <b className="invoice">{sale.invoiceNumber}</b>
                          </td>
                          <td>{sale.customerName}</td>
                          <td>{sale.itemCount}</td>
                          <td>{sale.cashier}</td>
                          <td>
                            {new Date(sale.createdAt).toLocaleString("en-IN", {
                              day: "2-digit",
                              month: "short",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </td>
                          <td className="right">
                            <b>{money.format(sale.total)}</b>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </article>
          </section>
        )}
        {helpOpen && (
          <div className="modal-backdrop">
            <div className="modal help-modal">
              <div className="modal-head">
                <div>
                  <span className="eyebrow">QUICK HELP</span>
                  <h2>PharmaCare support</h2>
                  <p>Common local-shop workflows.</p>
                </div>
                <button onClick={() => setHelpOpen(false)}>
                  <X />
                </button>
              </div>
              <div className="help-content">
                <b>New sale</b>
                <p>
                  Open Sales & Billing, scan a barcode or search a medicine,
                  then complete payment.
                </p>
                <b>Receive stock</b>
                <p>
                  Create a supplier first, then open Purchases and select
                  Receive stock.
                </p>
                <b>Expiry alerts</b>
                <p>Open Inventory and review batches marked LOW or EXPIRED.</p>
                <b>OCR medicine entry</b>
                <p>Open Medicines and select Scan medicine.</p>
              </div>
              <div className="modal-actions">
                <button className="primary" onClick={() => setHelpOpen(false)}>
                  Got it
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
