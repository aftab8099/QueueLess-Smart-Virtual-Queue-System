import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  BarChart3,
  CheckCircle2,
  Layers,
  MonitorSmartphone,
  Plus,
  RefreshCw,
  Settings2,
  Ticket,
  UserPlus,
  Users,
  XCircle,
} from "lucide-react";
import Badge from "../components/Badge";
import Button from "../components/Button";
import Card, { CardHeader } from "../components/Card";
import DataTable from "../components/DataTable";
import EmptyState from "../components/EmptyState";
import ErrorDisplay from "../components/ErrorDisplay";
import { PageHeader, Pagination, SearchInput, Select } from "../components/FormControls";
import { TokenStatusBadge } from "../components/QueueProgress";
import { CardSkeleton, StatCardsSkeleton } from "../components/Skeleton";
import StatCard from "../components/StatCard";
import { normalizeApiError } from "../services/api";
import { fetchDashboardStats, searchAdminTokens } from "../services/adminService";
import useQueueRealtime from "../hooks/useQueueRealtime";
import { formatDateTime } from "../utils/formatDate";

/**
 * Admin overview (Phase 7) — real aggregates from
 * GET /api/admin/dashboard/stats, updated live via admin socket
 * events. Queue overview is filterable per service/status and the
 * token search hits GET /api/admin/tokens (server-side, paginated).
 */
export default function AdminPage() {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [serviceFilter, setServiceFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [tokenSearch, setTokenSearch] = useState("");
  const [tokenResults, setTokenResults] = useState(null);
  const [tokenPage, setTokenPage] = useState(1);
  const [searching, setSearching] = useState(false);
  const searchTimer = useRef(null);

  const load = useCallback(async (silent = false) => {
    if (!silent) {
      setLoading(true);
      setError("");
    }
    try {
      const data = await fetchDashboardStats();
      setStats(data);
      setError("");
    } catch (err) {
      if (!silent) {
        setError(normalizeApiError(err, "Could not load admin statistics.").message);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const applyLiveStats = useCallback(
    (payload) => {
      if (payload && payload.stats) setStats(payload.stats);
      else load(true);
    },
    [load]
  );
  const { isLive } = useQueueRealtime(
    {
      "admin:dashboard_updated": applyLiveStats,
      "admin:queue_updated": applyLiveStats,
      "admin:counter_updated": applyLiveStats,
      "admin:service_updated": applyLiveStats,
      "settings:updated": () => load(true),
    },
    { onReconnect: () => load(true) }
  );

  useEffect(() => {
    if (isLive) return undefined;
    const timer = window.setInterval(() => {
      if (!document.hidden) load(true);
    }, 30000);
    return () => window.clearInterval(timer);
  }, [isLive, load]);

  // Debounced server-side token search.
  const runTokenSearch = useCallback(
    async (page = 1) => {
      if (!tokenSearch.trim() && statusFilter === "all" && serviceFilter === "all") {
        setTokenResults(null);
        return;
      }
      setSearching(true);
      try {
        const data = await searchAdminTokens({
          search: tokenSearch.trim() || undefined,
          status: statusFilter,
          serviceId: serviceFilter === "all" ? undefined : serviceFilter,
          page,
          limit: 10,
        });
        setTokenResults(data);
        setTokenPage(page);
      } catch {
        setTokenResults(null);
      } finally {
        setSearching(false);
      }
    },
    [tokenSearch, statusFilter, serviceFilter]
  );

  useEffect(() => {
    window.clearTimeout(searchTimer.current);
    searchTimer.current = window.setTimeout(() => runTokenSearch(1), 400);
    return () => window.clearTimeout(searchTimer.current);
  }, [runTokenSearch]);

  const serviceRows = useMemo(() => {
    const rows = stats ? stats.serviceWise || [] : [];
    return rows.filter((row) => {
      if (serviceFilter !== "all" && row.service.id !== serviceFilter) return false;
      if (statusFilter === "waiting") return row.waiting > 0;
      if (statusFilter === "serving") return row.serving > 0;
      if (statusFilter === "completed") return row.completedToday > 0;
      return true;
    });
  }, [stats, serviceFilter, statusFilter]);

  const trendHint = (change, label) =>
    change === 0
      ? `Same as yesterday (${label})`
      : `${change > 0 ? "+" : ""}${change} vs yesterday (${label})`;

  const quickActions = [
    { icon: Plus, label: "Create service", to: "/admin/services" },
    { icon: UserPlus, label: "Add staff member", to: "/admin/staff" },
    { icon: MonitorSmartphone, label: "Manage counters", to: "/admin/counters" },
    { icon: BarChart3, label: "View analytics", to: "/admin/analytics" },
    { icon: Settings2, label: "Queue settings", to: "/admin/settings" },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Admin Overview"
        description={`Live queue health across every service and counter${stats ? ` · ${stats.queueDate}` : ""}. ${isLive ? "Updates arrive live." : "Reconnecting to live updates…"}`}
        action={
          <Button variant="secondary" onClick={() => load(true)} disabled={loading}>
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Refresh
          </Button>
        }
      />

      {error && (
        <ErrorDisplay title="Admin statistics unavailable" message={error} onRetry={() => load()} />
      )}

      {loading ? (
        <StatCardsSkeleton />
      ) : stats ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard icon={Users} label="Total Registered Users" value={stats.totalRegisteredUsers} hint={`${stats.totalUsers} accounts in total`} />
          <StatCard icon={UserPlus} label="Total Staff Members" value={stats.totalStaffMembers} hint="Manage them in Staff" />
          <StatCard icon={Layers} label="Active Services" value={stats.activeServices} hint={`${stats.totalServices} services in total`} />
          <StatCard icon={MonitorSmartphone} label="Active Counters" value={stats.activeCounters} hint={`${stats.totalCounters} counters in total`} />
          <StatCard icon={Users} label="Waiting Tokens" value={stats.waitingTokens} hint={trendHint(stats.trends.tokensChange, `${stats.trends.tokensYesterday} tokens`)} />
          <StatCard icon={Ticket} label="Currently Serving" value={stats.currentlyServing} hint={`${stats.tokensToday} tokens taken today`} />
          <StatCard icon={CheckCircle2} label="Completed Today" value={stats.completedToday} hint={trendHint(stats.trends.completedChange, `${stats.trends.completedYesterday} completed`)} />
          <StatCard icon={XCircle} label="Cancelled Today" value={stats.cancelledToday} hint={`${stats.skippedToday} skipped today`} />
        </div>
      ) : null}

      <Card>
        <CardHeader title="Quick Actions" description="Jump straight to management screens." />
        <div className="grid gap-3 p-5 sm:grid-cols-2 sm:p-6 lg:grid-cols-5">
          {quickActions.map(({ icon: Icon, label, to }) => (
            <Link
              key={label}
              to={to}
              className="flex items-center gap-3 rounded-xl border border-line px-4 py-3.5 text-sm font-semibold text-heading transition hover:border-indigo-200 hover:bg-indigo-50/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:border-slate-800 dark:text-slate-100 dark:hover:bg-indigo-500/10"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-primary dark:bg-indigo-500/10 dark:text-indigo-300">
                <Icon className="h-4.5 w-4.5" aria-hidden="true" />
              </span>
              {label}
            </Link>
          ))}
        </div>
      </Card>

      <Card>
        <CardHeader
          title="Live Queue Overview"
          description="Per-service queue state for today. Filter or search tokens across the system."
        />
        <div className="flex flex-wrap gap-3 px-5 pt-4 sm:px-6">
          <SearchInput
            value={tokenSearch}
            onChange={setTokenSearch}
            placeholder="Search token number (e.g. A-008)"
            label="Search token number"
          />
          <Select
            value={serviceFilter}
            onChange={setServiceFilter}
            className="w-full sm:w-52"
            options={[
              { value: "all", label: "All services" },
              ...(stats ? stats.serviceWise : []).map((row) => ({
                value: row.service.id,
                label: row.service.name,
              })),
            ]}
          />
          <Select
            value={statusFilter}
            onChange={setStatusFilter}
            className="w-full sm:w-44"
            options={[
              { value: "all", label: "All statuses" },
              { value: "waiting", label: "Waiting" },
              { value: "serving", label: "Serving" },
              { value: "completed", label: "Completed" },
              { value: "cancelled", label: "Cancelled" },
              { value: "skipped", label: "Skipped" },
            ]}
          />
        </div>

        {loading ? (
          <div className="p-5 sm:p-6"><CardSkeleton className="h-48" /></div>
        ) : (
          <div className="pt-2">
            <DataTable
              emptyMessage="No services match these filters."
              columns={[
                {
                  key: "service",
                  label: "Service",
                  render: (row) => (
                    <div>
                      <p className="font-semibold">{row.service.name}</p>
                      <p className="text-xs text-body dark:text-slate-400">
                        {row.service.serviceCode} · {row.isOpen ? "Open" : "Closed"}
                        {!row.service.isActive ? " · Inactive" : ""}
                      </p>
                    </div>
                  ),
                },
                { key: "waiting", label: "Waiting", render: (row) => row.waiting },
                {
                  key: "nowServing",
                  label: "Now Serving",
                  render: (row) =>
                    row.nowServing.length ? row.nowServing.join(", ") : "—",
                },
                {
                  key: "counters",
                  label: "Active Counters",
                  render: (row) => `${row.activeCounters} / ${row.totalCounters}`,
                },
                { key: "completed", label: "Completed", render: (row) => row.completedToday },
                {
                  key: "wait",
                  label: "Avg Est. Wait",
                  render: (row) => `${row.estimatedWaitForNewJoiner} min`,
                },
              ]}
              rows={serviceRows.map((row) => ({ id: row.service.id, ...row }))}
            />
          </div>
        )}

        {(tokenSearch.trim() || statusFilter !== "all" || serviceFilter !== "all") && (
          <div className="border-t border-line dark:border-slate-800">
            <div className="px-5 pt-4 sm:px-6">
              <h3 className="text-sm font-semibold text-heading dark:text-white">
                Token search results {searching ? "· searching…" : ""}
              </h3>
            </div>
            {tokenResults && tokenResults.tokens.length ? (
              <>
                <DataTable
                  columns={[
                    { key: "token", label: "Token", render: (row) => <span className="font-semibold">{row.tokenNumber}</span> },
                    {
                      key: "customer",
                      label: "Customer",
                      render: (row) => (
                        <div>
                          <p>{row.customer ? row.customer.fullName : "—"}</p>
                          <p className="text-xs text-body dark:text-slate-400">{row.customer ? row.customer.email : ""}</p>
                        </div>
                      ),
                    },
                    { key: "service", label: "Service", render: (row) => row.service ? row.service.name : "—" },
                    { key: "status", label: "Status", render: (row) => <TokenStatusBadge status={row.status} /> },
                    {
                      key: "position",
                      label: "Position",
                      render: (row) => (row.position ? `#${row.position}` : "—"),
                    },
                    { key: "joined", label: "Joined", render: (row) => formatDateTime(row.joinedAt) },
                  ]}
                  rows={tokenResults.tokens}
                />
                <Pagination pagination={tokenResults.pagination} onPageChange={(page) => runTokenSearch(page)} />
              </>
            ) : (
              <p className="px-5 py-6 text-sm text-body dark:text-slate-400 sm:px-6">
                {searching ? "Searching tokens…" : "No tokens match this search."}
              </p>
            )}
          </div>
        )}
      </Card>

      <Card>
        <CardHeader title="Recent Queue Activity" description="Latest token updates today across all services." />
        {loading ? (
          <div className="p-5 sm:p-6"><CardSkeleton className="h-40" /></div>
        ) : stats && stats.recentActivity.length ? (
          <DataTable
            columns={[
              { key: "token", label: "Token", render: (row) => <span className="font-semibold">{row.tokenNumber}</span> },
              { key: "service", label: "Service", render: (row) => row.service },
              { key: "status", label: "Status", render: (row) => <TokenStatusBadge status={row.status} /> },
              { key: "updated", label: "Updated", render: (row) => formatDateTime(row.updatedAt) },
            ]}
            rows={stats.recentActivity}
          />
        ) : (
          <EmptyState
            icon={Ticket}
            title="No queue activity yet today"
            description="Tokens will appear here as customers join queues."
          />
        )}
      </Card>

      <p className="text-xs text-body dark:text-slate-500">
        <Badge tone="indigo">Live</Badge>{" "}
        Statistics come from MongoDB and refresh through Socket.io events after every queue operation.
      </p>
    </div>
  );
}
