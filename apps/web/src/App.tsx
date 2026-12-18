import { useEffect, useRef, useState } from "react";
import {
  LayoutDashboard,
  Users,
  Building2,
  Clock3,
  CalendarDays,
  Files,
  Wallet,
  ChartNoAxesCombined,
  Bell,
  Settings2,
  ScrollText,
  Search,
  ChevronsUpDown,
  ArrowUpRight,
  ArrowRight,
  Menu,
  Sun,
  Sparkles,
  CircleHelp,
  LogOut,
  Plus,
  Globe,
} from "lucide-react";
import { AnimatedNumber, Banner, ConfirmDialog, ScrollProgressBar } from "@hr360/ui";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { ToastProvider, useToast } from "./context/ToastContext";
import { TRANSLATIONS, type Locale } from "./i18n/translations";
import { LoginPage } from "./pages/LoginPage";
import { OnboardingWizard } from "./components/OnboardingWizard";
import { EmployeesPage } from "./pages/EmployeesPage";
import { CompanySettingsPage } from "./pages/CompanySettingsPage";
import { AttendancePage } from "./pages/AttendancePage";
import { LeavePage } from "./pages/LeavePage";
import { ReportsPage } from "./pages/ReportsPage";
import { DocumentsPage } from "./pages/DocumentsPage";
import { PayrollPage } from "./pages/PayrollPage";
import { NotificationsPage } from "./pages/NotificationsPage";
import { AuditLogsPage } from "./pages/AuditLogsPage";

type PageKey =
  | "dashboard"
  | "employees"
  | "attendance"
  | "leave"
  | "documents"
  | "payroll"
  | "notifications"
  | "reports"
  | "audit"
  | "company";

interface DashboardSummary {
  currency?: string;
  currencyDecimalPlaces?: number;
  headcount: {
    total: number;
    byDepartment: Record<string, number>;
  };
  attendance: {
    totalRecords: number;
    byStatus: Record<string, number>;
  };
  leave: {
    totalRequests: number;
    byStatus: Record<string, number>;
  };
}

function getInitials(email: string | undefined): string {
  if (!email) return "HR";
  const part = email.split("@")[0] ?? "HR";
  return part.slice(0, 2).toUpperCase();
}

function ProtectedShell() {
  const [locale, setLocale] = useState<Locale>("en");
  const [page, setPage] = useState<PageKey>("dashboard");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [search, setSearch] = useState("");
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== "undefined" ? navigator.onLine : true
  );
  const [pendingNavPage, setPendingNavPage] = useState<PageKey | null>(null);
  const [setupRequired, setSetupRequired] = useState(false);
  const [inviteToken, setInviteToken] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    return new URLSearchParams(window.location.search).get("invite");
  });
  const [invitePassword, setInvitePassword] = useState("");
  const [inviteConfirm, setInviteConfirm] = useState("");
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [inviteDoneEmail, setInviteDoneEmail] = useState<string | null>(null);
  const [inviteSubmitting, setInviteSubmitting] = useState(false);
  const { isDirty, setDirty } = useToast();

  function navigateTo(nextPage: PageKey) {
    setSidebarOpen(false);
    if (isDirty && nextPage !== page) {
      setPendingNavPage(nextPage);
      return;
    }
    const doc = document as Document & {
      startViewTransition?: (cb: () => void) => void;
    };
    const prefersReduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (doc.startViewTransition && !prefersReduced) {
      doc.startViewTransition(() => setPage(nextPage));
    } else {
      setPage(nextPage);
    }
  }

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  useEffect(() => {
    if (!isDirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isDirty]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
  const { user, roles, loading, signOut, hasAnyRole, apiFetch } = useAuth();
  const t = TRANSLATIONS[locale];

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = locale === "ar" ? "rtl" : "ltr";
  }, [locale]);

  useEffect(() => {
    if (!user) return;
    if (hasAnyRole(["hr_manager"])) {
      apiFetch("/api/onboarding").then(async (res) => {
        if (res.ok) {
          const json = (await res.json()) as { setupCompleted?: boolean };
          setSetupRequired(json.setupCompleted === false);
        }
      });
    }
    if (hasAnyRole(["hr_manager", "line_manager"])) {
      apiFetch("/api/reports").then(async (res) => {
        if (res.ok) {
          setSummary((await res.json()) as DashboardSummary);
        }
      });
    }
  }, [user, page]);

  if (loading) {
    return (
      <div className="auth-page">
        <div className="auth-card" style={{ textAlign: "center" }}>
          <p>Loading HR360...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    if (inviteToken && !inviteDoneEmail) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
          <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-lg p-6 space-y-4">
            <div>
              <h1 className="text-xl font-bold text-slate-900">
                Activate your HR360 Account
              </h1>
              <p className="text-sm text-slate-600 mt-1">
                Set a strong password (minimum 8 characters) to activate your workspace access.
              </p>
            </div>
            {inviteError ? (
              <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-700">
                {inviteError}
              </div>
            ) : null}
            <form
              className="space-y-3"
              onSubmit={async (e) => {
                e.preventDefault();
                setInviteError(null);
                if (invitePassword.length < 8) {
                  setInviteError("Password must be at least 8 characters.");
                  return;
                }
                if (invitePassword !== inviteConfirm) {
                  setInviteError("Passwords do not match.");
                  return;
                }
                setInviteSubmitting(true);
                try {
                  const res = await fetch("/api/invitations/accept", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ token: inviteToken, password: invitePassword }),
                  });
                  const json = (await res.json()) as { email?: string; error?: string };
                  if (!res.ok) {
                    setInviteError(json.error ?? "Activation failed.");
                    return;
                  }
                  setInviteDoneEmail(json.email ?? "your account");
                  setInviteToken(null);
                  window.history.replaceState({}, "", window.location.pathname);
                } catch {
                  setInviteError("Network error while activating account.");
                } finally {
                  setInviteSubmitting(false);
                }
              }}
            >
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  New Password
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={invitePassword}
                  onChange={(e) => setInvitePassword(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
                  placeholder="Minimum 8 characters"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Confirm Password
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={inviteConfirm}
                  onChange={(e) => setInviteConfirm(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
                  placeholder="Re-enter password"
                />
              </div>
              <button
                type="submit"
                disabled={inviteSubmitting}
                className="w-full button button-primary justify-center"
              >
                {inviteSubmitting ? "Activating..." : "Activate Account"}
              </button>
            </form>
          </div>
        </div>
      );
    }

    return (
      <LoginPage
        locale={locale}
        onToggleLocale={() => setLocale(locale === "en" ? "ar" : "en")}
      />
    );
  }

  const isSupportOnly =
    hasAnyRole(["support_observer"]) &&
    !hasAnyRole(["hr_manager", "line_manager", "employee"]);
  const canViewEmployees = hasAnyRole(["hr_manager", "line_manager"]);
  const canViewCompany = hasAnyRole(["hr_manager"]);
  const canViewReports = hasAnyRole([
    "hr_manager",
    "line_manager",
  ]);
  const canViewAudit = hasAnyRole(["hr_manager", "support_observer"]);

  const navItems: Array<{
    key: PageKey;
    label: string;
    caption?: string;
    icon: typeof Users;
    visible: boolean;
  }> = [
    {
      key: "employees",
      label: t.navEmployees,
      caption: "PEOPLE",
      icon: Users,
      visible: canViewEmployees,
    },
    {
      key: "attendance",
      label: t.navAttendance,
      caption: "HR OPERATIONS",
      icon: Clock3,
      visible: !isSupportOnly,
    },
    {
      key: "leave",
      label: t.navLeave,
      icon: CalendarDays,
      visible: !isSupportOnly,
    },
    {
      key: "documents",
      label: t.navDocuments,
      icon: Files,
      visible: !isSupportOnly,
    },
    {
      key: "payroll",
      label: t.navPayroll,
      icon: Wallet,
      visible: !isSupportOnly,
    },
    {
      key: "reports",
      label: t.navReports,
      caption: "INSIGHTS",
      icon: ChartNoAxesCombined,
      visible: canViewReports,
    },
    {
      key: "notifications",
      label: t.navNotifications,
      icon: Bell,
      visible: true,
    },
    {
      key: "company",
      label: t.navCompany,
      caption: "ADMINISTRATION",
      icon: Settings2,
      visible: canViewCompany,
    },
    {
      key: "audit",
      label: t.navAuditLogs,
      icon: ScrollText,
      visible: canViewAudit,
    },
  ];

  const visibleNav = navItems.filter((item) => item.visible);
  const currentLabel =
    page === "dashboard"
      ? t.navDashboard
      : (visibleNav.find((n) => n.key === page)?.label ?? t.navDashboard);

  const totalEmployees = summary?.headcount.total ?? 0;
  const presentCount = summary?.attendance.byStatus["present"] ?? 0;
  const pendingLeaves = summary?.leave.byStatus["pending"] ?? 0;
  const deptEntries = Object.entries(summary?.headcount.byDepartment ?? {});

  return (
    <div className="app-shell">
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
          onClick={() => {
            navigateTo("dashboard");
            setSidebarOpen(false);
          }}
          style={{ background: "none", border: 0, textAlign: "start" }}
        >
          <span className="brand-mark">
            <span>
              H<span className="brand-dot" />
            </span>
          </span>
          <span>
            HR<span className="brand-light">360</span>
            <small>PEOPLE. SIMPLIFIED.</small>
          </span>
        </button>

        <div className="workspace-picker">
          <button type="button" onClick={() => navigateTo("dashboard")}>
            <span className="company-icon">
              <Building2 size={18} />
            </span>
            <span>
              <strong>CLIENT_001</strong>
              <small>Independent workspace</small>
            </span>
            <ChevronsUpDown size={15} />
          </button>
        </div>

        <nav aria-label="Main navigation">
          <span className="nav-caption">WORKSPACE</span>
          <button
            type="button"
            onClick={() => {
              navigateTo("dashboard");
              setSidebarOpen(false);
            }}
            className={`nav-item ${page === "dashboard" ? "active" : ""}`}
            style={{ width: "100%", border: 0, background: page === "dashboard" ? undefined : "transparent" }}
          >
            <LayoutDashboard size={18} />
            {t.navDashboard}
            {page === "dashboard" ? <span className="active-dot" /> : null}
          </button>

          {visibleNav.map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.key}>
                {item.caption ? (
                  <span className="nav-caption">{item.caption}</span>
                ) : null}
                <button
                  type="button"
                  onClick={() => {
                    navigateTo(item.key);
                    setSidebarOpen(false);
                  }}
                  className={`nav-item ${page === item.key ? "active" : ""}`}
                  style={{
                    width: "100%",
                    border: 0,
                    background: page === item.key ? undefined : "transparent",
                  }}
                >
                  <Icon size={18} />
                  {item.label}
                  {item.key === "leave" && pendingLeaves > 0 ? (
                    <span className="nav-count">{pendingLeaves}</span>
                  ) : null}
                  {item.key === "notifications" ? (
                    <span className="notification-dot" />
                  ) : null}
                </button>
              </div>
            );
          })}
        </nav>

        <div className="sidebar-bottom">
          <div className="help-card">
            <span className="help-icon">
              <CircleHelp size={20} />
            </span>
            <strong>A little help goes a long way</strong>
            <p>We’re here for you and your people.</p>
            {canViewCompany ? (
              <button
                type="button"
                onClick={() => navigateTo("company")}
                style={{
                  background: "none",
                  border: 0,
                  padding: 0,
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "4px",
                }}
              >
                Get support <ArrowUpRight size={14} />
              </button>
            ) : null}
          </div>
          <div className="sidebar-powered">
            Powered by{" "}
            <strong>
              digital petti<span>â†—</span>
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
            <span>Workspace</span>
            <span className="breadcrumb-divider">/</span>
            <strong>{currentLabel}</strong>
          </div>

          <div className="topbar-tools">
            <div className="global-search">
              <Search size={17} />
              <input
                ref={searchInputRef}
                aria-label="Search workspace"
                placeholder="Search modules..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <kbd>âŒ˜ K</kbd>
              {search ? (
                <div className="search-results">
                  {visibleNav
                    .filter((n) =>
                      n.label.toLowerCase().includes(search.toLowerCase())
                    )
                    .map((n) => (
                      <button
                        key={n.key}
                        type="button"
                        onClick={() => {
                          navigateTo(n.key);
                          setSearch("");
                        }}
                        style={{
                          width: "100%",
                          border: 0,
                          background: "transparent",
                          cursor: "pointer",
                        }}
                      >
                        {n.label}
                        <ArrowUpRight size={14} />
                      </button>
                    ))}
                </div>
              ) : null}
            </div>

            <button
              type="button"
              className="button button-outline"
              style={{ height: "34px", padding: "0 10px", fontSize: "12px" }}
              onClick={() => setLocale(locale === "en" ? "ar" : "en")}
            >
              <Globe size={14} />
              {t.switchLang}
            </button>

            <button
              type="button"
              className="notification-button icon-button"
              aria-label="View notifications"
              onClick={() => navigateTo("notifications")}
            >
              <Bell size={19} />
              <i />
            </button>

            <span className="topbar-divider" />

            <span className="avatar c3">{getInitials(user.email)}</span>
            <span className="profile-name">
              <strong>{user.email?.split("@")[0]}</strong>
              <small>{roles[0] ?? "employee"}</small>
            </span>

            <button
              type="button"
              className="icon-button"
              aria-label={t.signOut}
              title={t.signOut}
              onClick={() => void signOut()}
            >
              <LogOut size={17} />
            </button>
          </div>
        </header>

        <main>
          <ScrollProgressBar />
          {!isOnline ? (
            <div className="px-6 pt-4">
              <Banner
                tone="warning"
                title="Offline mode"
                message="You are currently offline. Changes may not sync until your internet connection is restored."
              />
            </div>
          ) : null}
          {setupRequired && hasAnyRole(["hr_manager"]) ? (
            <div className="page-content">
              <OnboardingWizard
                locale={locale}
                onCompleted={() => {
                  setSetupRequired(false);
                  navigateTo("dashboard");
                }}
              />
            </div>
          ) : page === "dashboard" ? (
            <div className="page-content dashboard">
              <div className="page-heading">
                <div>
                  <div className="eyebrow">
                    <Sun size={16} /> HR360 WORKSPACE
                  </div>
                  <h1>
                    {t.dashboardWelcome} <span className="wave">👋</span>
                  </h1>
                  <p>{t.dashboardDesc}</p>
                </div>
                <div className="heading-actions">
                  <button
                    type="button"
                    className="button button-outline"
                    onClick={() => navigateTo("attendance")}
                  >
                    <Clock3 size={16} />
                    {t.navAttendance}
                  </button>
                  {canViewCompany ? (
                    <button
                      type="button"
                      className="button button-primary"
                      onClick={() => navigateTo("employees")}
                    >
                      <Plus size={17} />
                      {t.addEmployee}
                    </button>
                  ) : null}
                </div>
              </div>

              <div className="welcome-banner">
                <div className="welcome-decoration">
                  <Sparkles size={25} />
                </div>
                <div>
                  <strong>
                    A happier workplace starts with a little clarity.
                  </strong>
                  <p>
                    Your people, your priorities, all in one isolated client
                    workspace. Control Plane independent.
                  </p>
                </div>
                {canViewReports ? (
                  <button
                    type="button"
                    onClick={() => navigateTo("reports")}
                    style={{ border: 0, cursor: "pointer" }}
                  >
                    View insights <ArrowUpRight size={16} />
                  </button>
                ) : null}
                <div className="banner-orbit orbit-one" />
                <div className="banner-orbit orbit-two" />
              </div>

              {!canViewEmployees ? (
                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                  {[
                    {
                      key: "attendance" as PageKey,
                      title: t.navAttendance,
                      desc:
                        locale === "ar"
                          ? "تسجيل الدخول والخروج وساعات العمل"
                          : "Clock in/out and view attendance history",
                      icon: <Clock3 className="h-5 w-5 text-orange-600" />,
                    },
                    {
                      key: "leave" as PageKey,
                      title: t.navLeave,
                      desc:
                        locale === "ar"
                          ? "تقديم طلب إجازة ومتابعة الرصيد"
                          : "Request leave and check available balances",
                      icon: <CalendarDays className="h-5 w-5 text-orange-600" />,
                    },
                    {
                      key: "documents" as PageKey,
                      title: t.navDocuments,
                      desc:
                        locale === "ar"
                          ? "عرض وتحميل مستنداتك المعتمدة"
                          : "Access your personal HR documents",
                      icon: <Files className="h-5 w-5 text-orange-600" />,
                    },
                    {
                      key: "payroll" as PageKey,
                      title: t.navPayroll,
                      desc:
                        locale === "ar"
                          ? "عرض قسائم الرواتب المعتمدة"
                          : "View and download your payslips",
                      icon: <Wallet className="h-5 w-5 text-orange-600" />,
                    },
                    {
                      key: "notifications" as PageKey,
                      title: t.navNotifications,
                      desc:
                        locale === "ar"
                          ? "التنبيهات وتحديثات الموارد البشرية"
                          : "Read leave and payroll notifications",
                      icon: <Bell className="h-5 w-5 text-orange-600" />,
                    },
                  ].map((card) => (
                    <button
                      key={card.key}
                      type="button"
                      onClick={() => navigateTo(card.key)}
                      className="stat-card flex items-center justify-between gap-3 rounded-2xl border border-slate-100 bg-white p-5 text-start transition-all hover:border-orange-300"
                    >
                      <div className="flex items-center gap-3.5">
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-orange-50">
                          {card.icon}
                        </div>
                        <div>
                          <p className="text-sm font-bold text-slate-900">
                            {card.title}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500">
                            {card.desc}
                          </p>
                        </div>
                      </div>
                      <ArrowRight className="h-4 w-4 shrink-0 text-slate-400 rtl:rotate-180" />
                    </button>
                  ))}
                </div>
              ) : (
                <>
                  <div className="stats-grid">
                    <div className="stat-card">
                      <div className="stat-label">
                        {canViewCompany ? "Total employees" : "Team members"}
                        <span className="stat-icon green">
                          <Users size={18} />
                        </span>
                      </div>
                      <div className="stat-value">
                        <AnimatedNumber value={totalEmployees} />
                        <span className="stat-change green">Active</span>
                      </div>
                      <div className="stat-sub">Live directory count</div>
                      <div className="stat-footer">
                        Across {deptEntries.length || 1} department(s)
                        <button
                          type="button"
                          onClick={() => navigateTo("employees")}
                          style={{
                            border: 0,
                            background: "none",
                            cursor: "pointer",
                          }}
                        >
                          <ArrowUpRight size={15} />
                        </button>
                      </div>
                    </div>

                    <div className="stat-card">
                      <div className="stat-label">
                        Attendance records
                        <span className="stat-icon green">
                          <Clock3 size={18} />
                        </span>
                      </div>
                      <div className="stat-value">
                        <AnimatedNumber value={presentCount} />
                        <span className="stat-change green">Present</span>
                      </div>
                      <div className="stat-sub">Server-timestamped</div>
                      <div className="stat-footer">
                        View check-ins &amp; shifts
                        <button
                          type="button"
                          onClick={() => navigateTo("attendance")}
                          style={{
                            border: 0,
                            background: "none",
                            cursor: "pointer",
                          }}
                        >
                          <ArrowUpRight size={15} />
                        </button>
                      </div>
                    </div>

                    <div className="stat-card">
                      <div className="stat-label">
                        Pending leave requests
                        <span className="stat-icon amber">
                          <CalendarDays size={18} />
                        </span>
                      </div>
                      <div className="stat-value">
                        <AnimatedNumber value={pendingLeaves} />
                        <span className="stat-change amber">Needs review</span>
                      </div>
                      <div className="stat-sub">Leave workflow</div>
                      <div className="stat-footer">
                        Review balances &amp; approvals
                        <button
                          type="button"
                          onClick={() => navigateTo("leave")}
                          style={{
                            border: 0,
                            background: "none",
                            cursor: "pointer",
                          }}
                        >
                          <ArrowUpRight size={15} />
                        </button>
                      </div>
                    </div>

                    {canViewCompany ? (
                      <div className="stat-card">
                        <div className="stat-label">
                          Payroll precision
                          <span className="stat-icon green">
                            <Wallet size={18} />
                          </span>
                        </div>
                        <div className="stat-value">
                          {summary?.currency ?? "OMR"}
                          <span className="stat-change green">
                            {summary?.currencyDecimalPlaces ?? 3} decimals
                          </span>
                        </div>
                        <div className="stat-sub">Exact integer minor-unit math</div>
                        <div className="stat-footer">
                          View periods &amp; payslips
                          <button
                            type="button"
                            onClick={() => navigateTo("payroll")}
                            style={{
                              border: 0,
                              background: "none",
                              cursor: "pointer",
                            }}
                          >
                            <ArrowUpRight size={15} />
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="stat-card">
                        <div className="stat-label">
                          Team Reports
                          <span className="stat-icon green">
                            <ChartNoAxesCombined size={18} />
                          </span>
                        </div>
                        <div className="stat-value">
                          Analytics
                          <span className="stat-change green">Live</span>
                        </div>
                        <div className="stat-sub">Attendance &amp; leave insights</div>
                        <div className="stat-footer">
                          Open Reports Centre
                          <button
                            type="button"
                            onClick={() => navigateTo("reports")}
                            style={{
                              border: 0,
                              background: "none",
                              cursor: "pointer",
                            }}
                          >
                            <ArrowUpRight size={15} />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

              <div className="dashboard-row">
                <section className="panel department-panel">
                  <div className="panel-heading">
                    <div>
                      <h2>People by department</h2>
                      <p>Live distribution from your HR database.</p>
                    </div>
                  </div>
                  <div className="department-total">
                    <strong>{totalEmployees}</strong>
                    <span>Total employees</span>
                  </div>
                  <div className="department-bars">
                    {deptEntries.length === 0 ? (
                      <p className="text-sm text-muted-foreground">
                        Add departments and employees to see distribution.
                      </p>
                    ) : (
                      deptEntries.map(([dept, count], idx) => {
                        const tones = ["green", "sage", "gold", "lavender", "rose", "blue"];
                        const tone = tones[idx % tones.length] ?? "green";
                        const pct = totalEmployees
                          ? Math.round((count / totalEmployees) * 100)
                          : 0;
                        return (
                          <div className="department-item" key={dept}>
                            <div>
                              <span>
                                <i className={`legend-dot ${tone}`} />
                                {dept}
                              </span>
                              <strong>
                                {count}
                                <small>{pct}%</small>
                              </strong>
                            </div>
                            <div className="department-track">
                              <div
                                className={tone}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                  <button
                    type="button"
                    className="panel-bottom-link"
                    onClick={() => navigateTo("employees")}
                    style={{
                      background: "none",
                      border: 0,
                      cursor: "pointer",
                    }}
                  >
                    View directory <ArrowRight size={14} />
                  </button>
                </section>

                <section className="panel payroll-panel">
                  <div className="panel-heading">
                    <div>
                      <h2>Quick actions</h2>
                      <p>Role-scoped HR operations.</p>
                    </div>
                  </div>
                  <div style={{ display: "grid", gap: "10px" }}>
                    <button
                      type="button"
                      className="button button-outline full-button"
                      onClick={() => navigateTo("attendance")}
                    >
                      Check in / Check out <ArrowRight size={15} />
                    </button>
                    <button
                      type="button"
                      className="button button-outline full-button"
                      onClick={() => navigateTo("leave")}
                    >
                      Request or review leave <ArrowRight size={15} />
                    </button>
                    <button
                      type="button"
                      className="button button-outline full-button"
                      onClick={() => navigateTo("documents")}
                    >
                      Employee documents vault <ArrowRight size={15} />
                    </button>
                    <button
                      type="button"
                      className="button button-outline full-button"
                      onClick={() => navigateTo("payroll")}
                    >
                      Payroll &amp; payslips <ArrowRight size={15} />
                    </button>
                  </div>
                </section>
              </div>
              </>
              )}
            </div>
          ) : null}

          {page !== "dashboard" ? (
            <div className="page-content">
              {page === "employees" ? <EmployeesPage locale={locale} /> : null}
              {page === "attendance" ? <AttendancePage locale={locale} /> : null}
              {page === "leave" ? <LeavePage locale={locale} /> : null}
              {page === "documents" ? <DocumentsPage locale={locale} /> : null}
              {page === "payroll" ? <PayrollPage locale={locale} /> : null}
              {page === "notifications" ? (
                <NotificationsPage locale={locale} />
              ) : null}
              {page === "reports" ? (
                <ReportsPage
                  locale={locale}
                  onNavigate={(target) => setPage(target as typeof page)}
                />
              ) : null}
              {page === "audit" ? <AuditLogsPage locale={locale} /> : null}
              {page === "company" ? (
                <CompanySettingsPage locale={locale} />
              ) : null}
            </div>
          ) : null}
        </main>

        <footer className="page-footer">
          <span>© 2026 HR360. Made for your people.</span>
          <span>
            <span className="status-dot" /> Control Plane independent{" "}
            <span className="footer-separator">·</span>{" "}
            <span className="demo-label">Live Supabase</span>
          </span>
        </footer>
      </div>
      <ConfirmDialog
        open={pendingNavPage !== null}
        title="Discard unsaved changes?"
        description="You have unsaved edits on this page. Leaving now will discard your changes."
        confirmLabel="Discard changes"
        cancelLabel="Stay on page"
        tone="danger"
        onCancel={() => setPendingNavPage(null)}
        onConfirm={() => {
          const target = pendingNavPage;
          setPendingNavPage(null);
          setDirty(false);
          if (target) setPage(target);
        }}
      />
    </div>
  );
}

export function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <ProtectedShell />
      </ToastProvider>
    </AuthProvider>
  );
}
