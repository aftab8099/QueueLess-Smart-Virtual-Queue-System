import { useCallback, useEffect, useMemo, useState } from "react";
import { BarChart3, CheckCircle2, Clock3, Gauge, RefreshCw, SkipForward, Ticket, Timer, TrendingUp, XCircle } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import Button from "../../components/Button";
import Card, { CardHeader } from "../../components/Card";
import EmptyState from "../../components/EmptyState";
import ErrorDisplay from "../../components/ErrorDisplay";
import { PageHeader, Select } from "../../components/FormControls";
import Input from "../../components/Input";
import { CardSkeleton, StatCardsSkeleton } from "../../components/Skeleton";
import StatCard from "../../components/StatCard";
import { useTheme } from "../../context/ThemeContext";
import { normalizeApiError } from "../../services/api";
import { fetchAllServices, fetchAnalytics } from "../../services/adminService";
import useQueueRealtime from "../../hooks/useQueueRealtime";

const PIE_COLORS = ["#4f46e5", "#6366f1", "#8b5cf6", "#38bdf8", "#16a34a", "#f59e0b", "#ef4444"];

/**
 * Queue days run in QUEUE_TIMEZONE (Asia/Kolkata), which can differ
 * from the browser's local date — compute "today" in the queue
 * timezone so the default range always includes today's tokens.
 */
function queueToday() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function shiftDate(dateStr, days) {
  const date = new Date(`${dateStr}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function shortDate(isoDate) {
  const date = new Date(`${isoDate}T00:00:00`);
  return date.toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

/**
 * Admin analytics (Phase 7) — every chart is drawn from real
 * MongoDB aggregation over the selected date range. Empty ranges
 * show honest empty states; nothing is invented.
 */
export default function AdminAnalyticsPage() {
  const { theme } = useTheme();
  const [to, setTo] = useState(() => queueToday());
  const [from, setFrom] = useState(() => shiftDate(queueToday(), -6));
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [serviceId, setServiceId] = useState("");
  const [services, setServices] = useState([]);

  useEffect(() => {
    fetchAllServices()
      .then((list) => setServices(list || []))
      .catch(() => {});
  }, []);

  const load = useCallback(
    async (silent = false) => {
      if (!silent) {
        setLoading(true);
        setError("");
      }
      try {
        const data = await fetchAnalytics({ from, to, serviceId: serviceId || undefined });
        setAnalytics(data);
        setError("");
      } catch (err) {
        if (!silent) {
          setError(normalizeApiError(err, "Could not load analytics.").message);
        }
      } finally {
        setLoading(false);
      }
    },
    [from, to, serviceId]
  );

  useEffect(() => {
    load();
  }, [load]);

  useQueueRealtime(
    { "admin:dashboard_updated": () => load(true) },
    { onReconnect: () => load(true) }
  );

  const applyPreset = (days) => {
    const end = queueToday();
    setTo(end);
    setFrom(shiftDate(end, -(days - 1)));
  };

  const axisColor = theme === "dark" ? "#94a3b8" : "#64748b";
  const gridColor = theme === "dark" ? "#1e293b" : "#e2e8f0";
  const tooltipStyle = {
    backgroundColor: theme === "dark" ? "#0f172a" : "#ffffff",
    border: `1px solid ${gridColor}`,
    borderRadius: 10,
    color: theme === "dark" ? "#f1f5f9" : "#0f172a",
    fontSize: 13,
  };

  const daily = useMemo(
    () =>
      (analytics ? analytics.daily : []).map((row) => ({
        ...row,
        label: shortDate(row.date),
      })),
    [analytics]
  );
  const distribution = useMemo(
    () =>
      (analytics ? analytics.serviceDistribution : [])
        .filter((row) => row.total > 0)
        .map((row) => ({ name: row.service.name, value: row.total })),
    [analytics]
  );
  const statusData = useMemo(() => {
    if (!analytics) return [];
    const s = analytics.statusBreakdown;
    return [
      { name: "Waiting", value: s.waiting, fill: "#f59e0b" },
      { name: "Serving", value: s.serving, fill: "#6366f1" },
      { name: "Completed", value: s.completed, fill: "#16a34a" },
      { name: "Cancelled", value: s.cancelled, fill: "#ef4444" },
      { name: "Skipped", value: s.skipped, fill: "#94a3b8" },
    ];
  }, [analytics]);
  const summary = analytics ? analytics.summary : null;
  const hasData = summary && summary.totalTokens > 0;

  const chartEmpty = (title) => (
    <EmptyState
      icon={BarChart3}
      title={title}
      description="No token data exists in the selected date range yet."
    />
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Queue Analytics"
        description="Real token data aggregated from MongoDB for the selected range."
        action={
          <Button variant="secondary" onClick={() => load(true)} disabled={loading}>
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Refresh
          </Button>
        }
      />

      <Card className="p-5 sm:p-6">
        <div className="flex flex-wrap items-end gap-3">
          <Input
            label="From"
            type="date"
            value={from}
            max={to}
            onChange={(e) => setFrom(e.target.value)}
            className="w-full sm:w-48"
          />
          <Input
            label="To"
            type="date"
            value={to}
            min={from}
            onChange={(e) => setTo(e.target.value)}
            className="w-full sm:w-48"
          />
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => applyPreset(1)}>Today</Button>
            <Button variant="secondary" onClick={() => applyPreset(7)}>Last 7 days</Button>
            <Button variant="secondary" onClick={() => applyPreset(30)}>Last 30 days</Button>
          </div>
          <Select
            label="Service"
            value={serviceId}
            onChange={setServiceId}
            className="w-full sm:w-56"
            options={[
              { value: "", label: "All services" },
              ...services.map((s) => ({ value: s.id, label: s.name })),
            ]}
          />
          {analytics && (
            <p className="text-sm text-body dark:text-slate-400">
              Showing {analytics.from} to {analytics.to}
            </p>
          )}
        </div>
      </Card>

      {error && <ErrorDisplay title="Analytics unavailable" message={error} onRetry={() => load()} />}

      {loading ? (
        <StatCardsSkeleton />
      ) : summary ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard icon={Ticket} label="Total Tokens" value={summary.totalTokens} hint="Generated in selected range" />
          <StatCard icon={CheckCircle2} label="Completed" value={summary.completed} hint={summary.completionRate !== null ? `${summary.completionRate}% completion rate` : "No tokens in range"} />
          <StatCard icon={XCircle} label="Cancelled" value={summary.cancelled} hint="Cancelled by customer or admin" />
          <StatCard icon={SkipForward} label="Skipped" value={summary.skipped} hint="Skipped at the counter" />
          <StatCard
            icon={Clock3}
            label="Average Waiting Time"
            value={summary.avgWaitingMinutes !== null && summary.avgWaitingMinutes !== undefined ? `${summary.avgWaitingMinutes} min` : "—"}
            hint={
              summary.avgWaitingMinutes !== null && summary.avgWaitingMinutes !== undefined
                ? `Join to called, ${summary.waitingSampleSize} tokens`
                : "No called tokens in range"
            }
          />
          <StatCard
            icon={Timer}
            label="Average Service Duration"
            value={summary.avgServiceDurationMinutes !== null && summary.avgServiceDurationMinutes !== undefined ? `${summary.avgServiceDurationMinutes} min` : "—"}
            hint={
              summary.avgServiceDurationMinutes !== null && summary.avgServiceDurationMinutes !== undefined
                ? `Called to completed, ${summary.serviceDurationSampleSize} tokens`
                : "No completed tokens in range"
            }
          />
          <StatCard
            icon={Gauge}
            label="Completion Rate"
            value={summary.completionRate !== null ? `${summary.completionRate}%` : "—"}
            hint="Completed of all tokens in range"
          />
          <StatCard icon={TrendingUp} label="Waiting + Serving" value={summary.waiting + summary.serving} hint={`${summary.waiting} waiting · ${summary.serving} serving`} />
        </div>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Daily Tokens" description="Tokens joined vs completed per queue day." />
          <div className="p-5 sm:p-6">
            {loading ? (
              <CardSkeleton className="h-72" />
            ) : hasData ? (
              <ResponsiveContainer width="100%" height={300}>
                <BarChart data={daily} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                  <CartesianGrid stroke={gridColor} strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="label" tick={{ fill: axisColor, fontSize: 12 }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fill: axisColor, fontSize: 12 }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: 13 }} />
                  <Bar dataKey="joined" name="Joined" fill="#6366f1" radius={[6, 6, 0, 0]} isAnimationActive={false} />
                  <Bar dataKey="completed" name="Completed" fill="#16a34a" radius={[6, 6, 0, 0]} isAnimationActive={false} />
                  <Bar dataKey="cancelled" name="Cancelled" fill="#ef4444" radius={[6, 6, 0, 0]} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              chartEmpty("No daily data in this range")
            )}
          </div>
        </Card>

        <Card>
          <CardHeader title="Service Distribution" description="Tokens by service in range." />
          <div className="p-5 sm:p-6">
            {loading ? (
              <CardSkeleton className="h-72" />
            ) : distribution.length ? (
              <ResponsiveContainer width="100%" height={300}>
                <PieChart>
                  <Pie
                    data={distribution}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={62}
                    outerRadius={98}
                    paddingAngle={2}
                    isAnimationActive={false}
                  >
                    {distribution.map((entry, index) => (
                      <Cell key={entry.name} fill={PIE_COLORS[index % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: 13 }} />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              chartEmpty("No service data in this range")
            )}
          </div>
        </Card>
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader title="Token Status Breakdown" description="Waiting vs serving vs completed vs cancelled vs skipped." />
          <div className="p-5 sm:p-6">
            {loading ? (
              <CardSkeleton className="h-64" />
            ) : hasData ? (
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={statusData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                  <CartesianGrid stroke={gridColor} strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="name" tick={{ fill: axisColor, fontSize: 12 }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fill: axisColor, fontSize: 12 }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Bar dataKey="value" name="Tokens" radius={[6, 6, 0, 0]} isAnimationActive={false}>
                    {statusData.map((entry) => (
                      <Cell key={entry.name} fill={entry.fill} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : (
              chartEmpty("No status data in this range")
            )}
          </div>
        </Card>

        <Card>
          <CardHeader title="Hourly Queue Distribution" description="Tokens joined by hour of day (queue timezone)." />
          <div className="p-5 sm:p-6">
            {loading ? (
              <CardSkeleton className="h-64" />
            ) : analytics && analytics.peakHours.length ? (
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={analytics.peakHours} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                  <CartesianGrid stroke={gridColor} strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="label" tick={{ fill: axisColor, fontSize: 12 }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fill: axisColor, fontSize: 12 }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Bar dataKey="joined" name="Joined" fill="#8b5cf6" radius={[6, 6, 0, 0]} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              chartEmpty("No peak-hour data in this range")
            )}
          </div>
        </Card>
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader title="Average Waiting Time by Service" description="Real join-to-called average in range (minutes)." />
          <div className="p-5 sm:p-6">
            {loading ? (
              <CardSkeleton className="h-64" />
            ) : analytics && (analytics.avgWaitByService || []).some((r) => r.avgWaitingMinutes !== null) ? (
              <ResponsiveContainer width="100%" height={260}>
                <BarChart
                  data={(analytics.avgWaitByService || [])
                    .filter((r) => r.avgWaitingMinutes !== null)
                    .map((r) => ({ name: r.service.name, minutes: r.avgWaitingMinutes }))}
                  margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
                >
                  <CartesianGrid stroke={gridColor} strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="name" tick={{ fill: axisColor, fontSize: 12 }} axisLine={false} tickLine={false} interval={0} angle={-12} textAnchor="end" height={48} />
                  <YAxis tick={{ fill: axisColor, fontSize: 12 }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={tooltipStyle} formatter={(v) => [`${v} min`, "Avg wait"]} />
                  <Bar dataKey="minutes" name="Avg wait (min)" fill="#38bdf8" radius={[6, 6, 0, 0]} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              chartEmpty("No waiting-time data in this range")
            )}
          </div>
        </Card>

        <Card>
          <CardHeader title="Weekly Token Trend" description="Last 8 queue-weeks: joined vs completed." />
          <div className="p-5 sm:p-6">
            {loading ? (
              <CardSkeleton className="h-64" />
            ) : analytics && (analytics.weeklyTrend || []).some((w) => w.joined > 0) ? (
              <ResponsiveContainer width="100%" height={260}>
                <BarChart
                  data={(analytics.weeklyTrend || []).map((w) => ({
                    ...w,
                    label: shortDate(w.weekStart),
                  }))}
                  margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
                >
                  <CartesianGrid stroke={gridColor} strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="label" tick={{ fill: axisColor, fontSize: 12 }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fill: axisColor, fontSize: 12 }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: 13 }} />
                  <Bar dataKey="joined" name="Joined" fill="#6366f1" radius={[6, 6, 0, 0]} isAnimationActive={false} />
                  <Bar dataKey="completed" name="Completed" fill="#16a34a" radius={[6, 6, 0, 0]} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              chartEmpty("No weekly data yet")
            )}
          </div>
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Service Utilization"
          description="Utilization = completed share of finished tokens (completed ÷ completed + cancelled + skipped) in range."
        />
        <div className="overflow-x-auto p-5 sm:p-6">
          {loading ? (
            <CardSkeleton className="h-40" />
          ) : analytics && (analytics.serviceUtilization || []).length ? (
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs uppercase tracking-wide text-body dark:border-slate-800 dark:text-slate-400">
                  <th className="py-2 pr-4 font-semibold">Service</th>
                  <th className="py-2 pr-4 font-semibold">Tokens</th>
                  <th className="py-2 pr-4 font-semibold">Completed</th>
                  <th className="py-2 pr-4 font-semibold">Cancelled</th>
                  <th className="py-2 pr-4 font-semibold">Skipped</th>
                  <th className="py-2 pr-4 font-semibold">Counters</th>
                  <th className="py-2 font-semibold">Utilization</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line dark:divide-slate-800">
                {(analytics.serviceUtilization || []).map((row) => (
                  <tr key={row.service.id}>
                    <td className="py-3 pr-4 font-semibold text-heading dark:text-white">{row.service.name}</td>
                    <td className="py-3 pr-4">{row.tokens}</td>
                    <td className="py-3 pr-4">{row.completed}</td>
                    <td className="py-3 pr-4">{row.cancelled}</td>
                    <td className="py-3 pr-4">{row.skipped}</td>
                    <td className="py-3 pr-4">{row.counters}</td>
                    <td className="py-3">
                      {row.utilizationPercent !== null ? (
                        <span className="flex items-center gap-2">
                          <span className="h-2 w-24 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                            <span
                              className="block h-full rounded-full bg-primary"
                              style={{ width: `${Math.min(100, row.utilizationPercent)}%` }}
                            />
                          </span>
                          <span className="font-semibold text-heading dark:text-white">
                            {row.utilizationPercent}%
                          </span>
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            chartEmpty("No service data in this range")
          )}
        </div>
      </Card>

    </div>
  );
}
