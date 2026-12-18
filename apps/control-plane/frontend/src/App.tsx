import React, { useEffect, useState } from "react";
import {
  LayoutDashboard,
  Building2,
  Server,
  Layers,
  Activity,
  ScrollText,
  ShieldCheck,
  ChevronsUpDown,
  Search,
  Bell,
  Menu,
} from "lucide-react";
import { Card, StatusPill } from "@hr360/ui";

const API_BASE =
  (import.meta.env.VITE_CP_API_URL as string | undefined) ??
  "http://localhost:4000";

type TabKey =
  | "overview"
  | "clients"
  | "installations"
  | "releases"
  | "errors"
  | "audit";

interface OverviewData {
  registeredClients: number;
  totalInstallations: number;
  healthyInstallations: number;
  latestRelease: string;
  recentErrors: number;
}

interface ClientItem {
  id: string;
  companyCode: string;
  companyName: string;
  primaryContactEmail: string;
  status: string;
}

interface InstallationItem {
  id: string;
  clientId: string;
  appUrl: string;
  supabaseRegion: string;
  currentVersion: string | null;
  connectionStatus: string;
  lastHealthStatus: string;
}

interface ReleaseItem {
  id: string;
  version: string;
  changelog: string;
  migrationVersion: string;
  status: string;
}

interface AuditItem {
  id: string;
  actorRole: string;
  action: string;
  targetType: string;
  result: string;
  createdAt: string;
}

interface TelemetryItem {
  id: string;
  appVersion: string;
  serviceName: string;
  errorCode: string;
  severity: string;
  sanitizedMessage: string;
  occurredAt: string;
}

export function App() {
  const [tab, setTab] = useState<TabKey>("overview");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [apiOnline, setApiOnline] = useState(false);
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [clients, setClients] = useState<ClientItem[]>([]);
  const [installations, setInstallations] = useState<InstallationItem[]>([]);
  const [releases, setReleases] = useState<ReleaseItem[]>([]);
  const [auditEvents, setAuditEvents] = useState<AuditItem[]>([]);
  const [telemetryEvents, setTelemetryEvents] = useState<TelemetryItem[]>([]);

  const [newClient, setNewClient] = useState({
    companyCode: "",
    companyName: "",
    primaryContactName: "",
    primaryContactEmail: "",
  });

  async function refreshAll() {
    try {
      const [hRes, mRes, cRes, iRes, rRes, aRes] = await Promise.all([
        fetch(`${API_BASE}/v1/health`),
        fetch(`${API_BASE}/v1/monitoring/overview`),
        fetch(`${API_BASE}/v1/clients`),
        fetch(`${API_BASE}/v1/installations`),
        fetch(`${API_BASE}/v1/releases`),
        fetch(`${API_BASE}/v1/audit-events`),
      ]);
      setApiOnline(hRes.ok);
      if (mRes.ok) {
        const m = (await mRes.json()) as {
          overview: OverviewData;
          telemetryEvents: TelemetryItem[];
        };
        setOverview(m.overview);
        setTelemetryEvents(m.telemetryEvents ?? []);
      }
      if (cRes.ok) {
        const c = (await cRes.json()) as { clients: ClientItem[] };
        setClients(c.clients);
      }
      if (iRes.ok) {
        const i = (await iRes.json()) as { installations: InstallationItem[] };
        setInstallations(i.installations);
      }
      if (rRes.ok) {
        const r = (await rRes.json()) as { releases: ReleaseItem[] };
        setReleases(r.releases);
      }
      if (aRes.ok) {
        const a = (await aRes.json()) as { auditEvents: AuditItem[] };
        setAuditEvents(a.auditEvents);
      }
    } catch {
      setApiOnline(false);
    }
  }

  useEffect(() => {
    void refreshAll();
  }, []);

  async function handleCreateClient(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch(`${API_BASE}/v1/clients`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(newClient),
    });
    if (res.ok) {
      setNewClient({
        companyCode: "",
        companyName: "",
        primaryContactName: "",
        primaryContactEmail: "",
      });
      await refreshAll();
    }
  }

  const navItems: Array<{ key: TabKey; label: string; icon: typeof LayoutDashboard }> = [
    { key: "overview", label: "Overview", icon: LayoutDashboard },
    { key: "clients", label: "Clients", icon: Building2 },
    { key: "installations", label: "Installations", icon: Server },
    { key: "releases", label: "Releases", icon: Layers },
    { key: "errors", label: "Error Center", icon: Activity },
    { key: "audit", label: "Audit Logs", icon: ScrollText },
  ];

  return (
    <div className="app-shell control-theme">
      {sidebarOpen ? (
        <button
          type="button"
          className="sidebar-backdrop"
          aria-label="Close navigation"
          onClick={() => setSidebarOpen(false)}
        />
      ) : null}

      <aside className={`sidebar ${sidebarOpen ? "is-open" : ""}`}>
        <button
          type="button"
          className="brand"
          onClick={() => setTab("overview")}
          style={{ background: "none", border: 0, textAlign: "start" }}
        >
          <span className="brand-mark">
            <Layers size={22} />
          </span>
          <span>
            digital petti
            <small>CONTROL PLANE</small>
          </span>
        </button>

        <div className="workspace-picker">
          <button type="button" onClick={() => setTab("overview")}>
            <span className="company-icon">
              <Building2 size={18} />
            </span>
            <span>
              <strong>Digital Petti</strong>
              <small>Operator workspace</small>
            </span>
            <ChevronsUpDown size={15} />
          </button>
        </div>

        <nav aria-label="Control Plane navigation">
          <span className="nav-caption">WORKSPACE</span>
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  setTab(item.key);
                  setSidebarOpen(false);
                }}
                className={`nav-item ${tab === item.key ? "active" : ""}`}
                style={{
                  width: "100%",
                  border: 0,
                  background: tab === item.key ? undefined : "transparent",
                }}
              >
                <Icon size={18} />
                {item.label}
                {tab === item.key ? <span className="active-dot" /> : null}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-bottom">
          <div className="sidebar-powered">
            Powered by{" "}
            <strong>
              digital petti<span>↗</span>
            </strong>
          </div>
        </div>
      </aside>

      <div className="main-shell">
        <header className="topbar">
          <div className="breadcrumb">
            <button
              type="button"
              className="mobile-toggle icon-button"
              aria-label="Open navigation"
              onClick={() => setSidebarOpen(true)}
            >
              <Menu size={20} />
            </button>
            <span>Control Plane</span>
            <span className="breadcrumb-divider">/</span>
            <strong>{navItems.find((n) => n.key === tab)?.label}</strong>
          </div>

          <div className="topbar-tools">
            <div className="global-search">
              <Search size={17} />
              <input placeholder="Search clients, installations..." />
              <kbd>⌘ K</kbd>
            </div>
            <StatusPill
              label={apiOnline ? "API Online" : "API Offline"}
              tone={apiOnline ? "healthy" : "warning"}
            />
            <span className="topbar-divider" />
            <button
              type="button"
              className="notification-button icon-button"
              onClick={() => setTab("errors")}
              aria-label="Error Center"
            >
              <Bell size={19} />
            </button>
          </div>
        </header>

        <main>
          <div className="page-content control-plane">
            <div className="page-heading">
              <div>
                <div className="eyebrow">
                  <ShieldCheck size={15} /> DIGITAL PETTI CONTROL PLANE
                </div>
                <h1>
                  {tab === "overview"
                    ? "Your installations. In good hands."
                    : navItems.find((n) => n.key === tab)?.label}
                </h1>
                <p>
                  Manage software operations independently from company HR
                  activities.
                </p>
              </div>
            </div>

            <div className="control-banner">
              <ShieldCheck size={24} />
              <div>
                <strong>Software operations, not people operations.</strong>
                <p>
                  Client HR records stay with the client. Technical support
                  access always requires scoped approval.
                </p>
              </div>
              <span className="badge">Operator workspace</span>
            </div>

            {tab === "overview" ? (
              <div className="stats-grid">
                <div className="stat-card">
                  <div className="stat-label">
                    Registered clients
                    <span className="stat-icon green">
                      <Building2 size={18} />
                    </span>
                  </div>
                  <div className="stat-value">
                    {overview?.registeredClients ?? 0}
                  </div>
                </div>
                <div className="stat-card">
                  <div className="stat-label">
                    Installations
                    <span className="stat-icon green">
                      <Server size={18} />
                    </span>
                  </div>
                  <div className="stat-value">
                    {overview?.totalInstallations ?? 0}
                  </div>
                </div>
                <div className="stat-card">
                  <div className="stat-label">
                    Healthy installations
                    <span className="stat-icon green">
                      <Activity size={18} />
                    </span>
                  </div>
                  <div className="stat-value">
                    {overview?.healthyInstallations ?? 0}
                  </div>
                </div>
                <div className="stat-card">
                  <div className="stat-label">
                    Latest stable release
                    <span className="stat-icon green">
                      <Layers size={18} />
                    </span>
                  </div>
                  <div className="stat-value">
                    v{overview?.latestRelease ?? "1.0.0"}
                  </div>
                </div>
              </div>
            ) : null}

            {tab === "clients" ? (
              <Card title="Clients">
                <form
                  onSubmit={handleCreateClient}
                  className="mb-4 grid gap-2 md:grid-cols-5"
                >
                  <input
                    required
                    placeholder="Code (CLIENT_001)"
                    value={newClient.companyCode}
                    onChange={(e) =>
                      setNewClient({
                        ...newClient,
                        companyCode: e.target.value,
                      })
                    }
                    className="rounded-lg border px-3 py-2 text-sm"
                  />
                  <input
                    required
                    placeholder="Company Name"
                    value={newClient.companyName}
                    onChange={(e) =>
                      setNewClient({
                        ...newClient,
                        companyName: e.target.value,
                      })
                    }
                    className="rounded-lg border px-3 py-2 text-sm"
                  />
                  <input
                    required
                    placeholder="Contact Name"
                    value={newClient.primaryContactName}
                    onChange={(e) =>
                      setNewClient({
                        ...newClient,
                        primaryContactName: e.target.value,
                      })
                    }
                    className="rounded-lg border px-3 py-2 text-sm"
                  />
                  <input
                    required
                    type="email"
                    placeholder="Contact Email"
                    value={newClient.primaryContactEmail}
                    onChange={(e) =>
                      setNewClient({
                        ...newClient,
                        primaryContactEmail: e.target.value,
                      })
                    }
                    className="rounded-lg border px-3 py-2 text-sm"
                  />
                  <button type="submit" className="button button-primary">
                    Add Client
                  </button>
                </form>
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>CODE</th>
                        <th>COMPANY</th>
                        <th>CONTACT</th>
                        <th>STATUS</th>
                      </tr>
                    </thead>
                    <tbody>
                      {clients.map((c) => (
                        <tr key={c.id}>
                          <td className="font-mono">{c.companyCode}</td>
                          <td>{c.companyName}</td>
                          <td>{c.primaryContactEmail}</td>
                          <td>
                            <StatusPill label={c.status} tone="neutral" />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            ) : null}

            {tab === "installations" ? (
              <Card title="Installations">
                <ul className="divide-y text-sm">
                  {installations.length === 0 ? (
                    <li className="py-2 text-muted-foreground">
                      No installations registered yet.
                    </li>
                  ) : (
                    installations.map((i) => (
                      <li key={i.id} className="flex justify-between py-2">
                        <span>
                          {i.appUrl} ({i.supabaseRegion}) — v
                          {i.currentVersion ?? "unregistered"}
                        </span>
                        <StatusPill
                          label={i.connectionStatus}
                          tone="neutral"
                        />
                      </li>
                    ))
                  )}
                </ul>
              </Card>
            ) : null}

            {tab === "releases" ? (
              <Card title="Releases">
                <ul className="divide-y text-sm">
                  {releases.map((r) => (
                    <li key={r.id} className="flex justify-between py-2">
                      <span>
                        <strong>v{r.version}</strong> — {r.changelog} (migration{" "}
                        <code>{r.migrationVersion}</code>)
                      </span>
                      <StatusPill label={r.status} tone="healthy" />
                    </li>
                  ))}
                </ul>
              </Card>
            ) : null}

            {tab === "errors" ? (
              <Card
                title="Error Center (PII-Free Allowlisted Telemetry)"
                subtitle="All messages are scrubbed at the client edge before transmission."
              >
                <ul className="divide-y text-xs">
                  {telemetryEvents.length === 0 ? (
                    <li className="py-2 text-muted-foreground">
                      No error events reported.
                    </li>
                  ) : (
                    telemetryEvents.map((e) => (
                      <li key={e.id} className="py-2">
                        <strong>[{e.severity.toUpperCase()}]</strong>{" "}
                        {e.serviceName} (<code>{e.errorCode}</code>, v
                        {e.appVersion}): {e.sanitizedMessage}
                      </li>
                    ))
                  )}
                </ul>
              </Card>
            ) : null}

            {tab === "audit" ? (
              <Card title="Audit Events">
                <ul className="divide-y text-xs">
                  {auditEvents.map((a) => (
                    <li key={a.id} className="py-2">
                      {new Date(a.createdAt).toLocaleString()} — [{a.actorRole}]{" "}
                      <strong>{a.action}</strong> ({a.targetType}) → {a.result}
                    </li>
                  ))}
                </ul>
              </Card>
            ) : null}
          </div>
        </main>

        <footer className="page-footer">
          <span>© 2026 Digital Petti. Control Plane.</span>
          <span>
            <span className="status-dot" /> All systems operational
          </span>
        </footer>
      </div>
    </div>
  );
}
