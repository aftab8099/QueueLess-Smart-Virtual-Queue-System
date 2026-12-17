import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  CheckCircle2,
  History,
  Plus,
  Ticket,
  TicketX,
  Users,
} from "lucide-react";
import ActiveTokenCard from "../../components/ActiveTokenCard";
import Button from "../../components/Button";
import Card, { CardHeader } from "../../components/Card";
import EmptyState from "../../components/EmptyState";
import ErrorDisplay from "../../components/ErrorDisplay";
import { TokenStatusBadge } from "../../components/QueueProgress";
import { CardSkeleton, StatCardsSkeleton } from "../../components/Skeleton";
import StatCard from "../../components/StatCard";
import { useAuth } from "../../context/AuthContext";
import { normalizeApiError } from "../../services/api";
import {
  fetchMyActiveTokens,
  fetchMyHistory,
  fetchMyStats,
} from "../../services/queueService";
import { formatDateTime } from "../../utils/formatDate";
import useQueueRealtime from "../../hooks/useQueueRealtime";

/**
 * User dashboard overview (Phase 5) — fully connected to the real
 * backend: statistics from /queue/my-stats, active tokens from
 * /queue/my-token, recent activity from /queue/my-history.
 */
export default function DashboardPage() {
  const { user } = useAuth();
  const [stats, setStats] = useState(null);
  const [activeTokens, setActiveTokens] = useState([]);
  const [recent, setRecent] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async (silent = false) => {
    if (!silent) {
      setLoading(true);
      setError("");
    }
    try {
      const [statsData, tokenData, historyData] = await Promise.all([
        fetchMyStats(),
        fetchMyActiveTokens(),
        fetchMyHistory({ page: 1, limit: 5, status: "all" }),
      ]);
      setStats(statsData);
      setActiveTokens(tokenData.activeTokens || []);
      setRecent(historyData.tokens || []);
    } catch (err) {
      if (!silent) {
        setError(
          normalizeApiError(err, "Could not load your dashboard. Please try again.")
            .message
        );
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Live updates (Phase 6): any own-token event refreshes stats,
  // active token and recent activity from REST without a reload.
  const refreshLive = useCallback(() => load(true), [load]);
  const { isLive } = useQueueRealtime(
    {
      "queue:joined": refreshLive,
      "queue:position_updated": refreshLive,
      "queue:wait_time_updated": refreshLive,
      "queue:token_called": refreshLive,
      "queue:token_completed": refreshLive,
      "queue:token_cancelled": refreshLive,
      "queue:token_skipped": refreshLive,
      "queue:status_updated": refreshLive,
    },
    { onReconnect: refreshLive }
  );

  useEffect(() => {
    if (isLive) return undefined;
    const timer = window.setInterval(() => {
      if (!document.hidden) load(true);
    }, 30000);
    return () => window.clearInterval(timer);
  }, [isLive, load]);

  const firstName = user ? user.fullName.split(" ")[0] : "";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-heading dark:text-white">
            Welcome back, {firstName}!
          </h2>
          <p className="mt-1 text-sm text-body dark:text-slate-400">
            Here is what is happening with your queues today.
            {isLive ? " Updates arrive live." : " Reconnecting to live updates…"}
          </p>
        </div>
        <Button to="/dashboard/services" size="lg">
          <Plus className="h-4.5 w-4.5" aria-hidden="true" />
          Join a Queue
        </Button>
      </div>

      {error && (
        <ErrorDisplay title="Dashboard unavailable" message={error} onRetry={() => load()} />
      )}

      {loading ? (
        <StatCardsSkeleton />
      ) : stats ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            icon={Ticket}
            label="Active Tokens"
            value={stats.activeTokens}
            hint={
              stats.servingTokens > 0
                ? `${stats.servingTokens} being served now`
                : stats.waitingTokens > 0
                  ? `${stats.waitingTokens} waiting`
                  : "No token in a queue right now"
            }
          />
          <StatCard
            icon={CheckCircle2}
            label="Completed Visits"
            value={stats.completedVisits}
            hint="Tokens served to completion"
          />
          <StatCard
            icon={TicketX}
            label="Cancelled Tokens"
            value={stats.cancelledTokens}
            hint="Tokens you cancelled"
          />
          <StatCard
            icon={Users}
            label="Total Visits"
            value={stats.totalVisits}
            hint="All tokens you have ever taken"
          />
        </div>
      ) : null}

      {loading ? (
        <CardSkeleton className="h-72" />
      ) : activeTokens.length > 0 ? (
        <div className="space-y-4">
          {activeTokens.map((token) => (
            <ActiveTokenCard key={token.id} token={token} onChanged={() => load(true)} />
          ))}
        </div>
      ) : (
        !error && (
          <Card>
            <EmptyState
              icon={Ticket}
              title="You have no active token"
              description="Join a queue from your phone and track your turn without standing in line."
              action={
                <Button to="/dashboard/services">
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Join a Queue
                </Button>
              }
            />
          </Card>
        )
      )}

      <Card>
        <CardHeader
          title="Recent Activity"
          description="Your latest tokens across services."
          action={
            <Link
              to="/dashboard/history"
              className="inline-flex items-center gap-1 text-sm font-semibold text-primary transition hover:text-primary-hover dark:text-indigo-300"
            >
              View history
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          }
        />
        <div className="px-5 pb-5 pt-3 sm:px-6">
          {loading ? (
            <div className="space-y-3" role="status" aria-label="Loading recent activity">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="h-14 animate-pulse rounded-xl bg-slate-200/70 dark:bg-slate-800"
                />
              ))}
            </div>
          ) : recent.length === 0 ? (
            <EmptyState
              icon={History}
              title="No queue activity yet"
              description="Tokens you take will appear here with their status."
            />
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800/60">
              {recent.map((token) => (
                <li key={token.id} className="flex flex-wrap items-center gap-3 py-3.5">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-primary dark:bg-indigo-500/10 dark:text-indigo-300">
                    <Ticket className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-heading dark:text-white">
                      {token.tokenNumber}
                      {token.service ? ` · ${token.service.name}` : ""}
                    </p>
                    <p className="truncate text-[13px] text-body dark:text-slate-400">
                      {token.queueDate} · Joined {formatDateTime(token.joinedAt)}
                    </p>
                  </div>
                  <TokenStatusBadge status={token.status} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>
    </div>
  );
}
