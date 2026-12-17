import { useCallback, useEffect, useRef, useState } from "react";
import { Plus, RefreshCw, Ticket } from "lucide-react";
import ActiveTokenCard from "../../components/ActiveTokenCard";
import Button from "../../components/Button";
import Card from "../../components/Card";
import EmptyState from "../../components/EmptyState";
import ErrorDisplay from "../../components/ErrorDisplay";
import { CardSkeleton } from "../../components/Skeleton";
import { normalizeApiError } from "../../services/api";
import { fetchMyActiveTokens } from "../../services/queueService";
import useQueueRealtime from "../../hooks/useQueueRealtime";
import { CalledSoundToggle } from "../../components/NotificationToast";

const FALLBACK_POLL_MS = 30000;

/**
 * Active token page (Phase 5 + 6): real token(s) from
 * /queue/my-token, updated live via Socket.io events. If the socket
 * disconnects, an honest 30-second fallback poll keeps data fresh
 * until reconnection (which also refetches REST state).
 */
export default function MyTokenPage() {
  const [activeTokens, setActiveTokens] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [lastUpdated, setLastUpdated] = useState(null);
  const firstLoad = useRef(true);

  const load = useCallback(async (manual = false) => {
    if (manual) setRefreshing(true);
    try {
      const data = await fetchMyActiveTokens();
      setActiveTokens(data.activeTokens || []);
      setError("");
      setLastUpdated(new Date());
    } catch (err) {
      if (firstLoad.current) {
        setError(
          normalizeApiError(err, "Could not load your token. Please try again.")
            .message
        );
      }
    } finally {
      firstLoad.current = false;
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const applyLiveToken = useCallback(
    (payload) => {
      const token = payload && payload.token;
      if (token) {
        setActiveTokens((current) => {
          if (["completed", "cancelled", "skipped"].includes(token.status)) {
            return current.filter((t) => t.id !== token.id);
          }
          const exists = current.some((t) => t.id === token.id);
          return exists
            ? current.map((t) => (t.id === token.id ? { ...t, ...token } : t))
            : [...current, token];
        });
        setLastUpdated(new Date());
      }
      // REST remains authoritative — reconcile in the background.
      load();
    },
    [load]
  );

  const { isLive } = useQueueRealtime(
    {
      "queue:joined": applyLiveToken,
      "queue:position_updated": applyLiveToken,
      "queue:wait_time_updated": applyLiveToken,
      "queue:token_called": applyLiveToken,
      "queue:token_completed": applyLiveToken,
      "queue:token_cancelled": applyLiveToken,
      "queue:token_skipped": applyLiveToken,
      "queue:status_updated": () => load(),
    },
    { onReconnect: () => load() }
  );

  // Fallback polling only while the socket is disconnected.
  useEffect(() => {
    if (isLive) return undefined;
    const timer = window.setInterval(() => {
      if (!document.hidden) load();
    }, FALLBACK_POLL_MS);
    return () => window.clearInterval(timer);
  }, [isLive, load]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-heading dark:text-white">
            My Token
          </h2>
          <p className="mt-1 text-sm text-body dark:text-slate-400">
            Your live place in the queue.{" "}
            {isLive
              ? "Live updates are on — no refresh needed."
              : "Live connection interrupted — refreshing every 30 seconds until it reconnects."}
            {lastUpdated && (
              <> Last updated {lastUpdated.toLocaleTimeString()}.</>
            )}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <CalledSoundToggle />
          <Button
          variant="secondary"
          onClick={() => load(true)}
          disabled={refreshing || loading}
        >
          <RefreshCw
            className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`}
            aria-hidden="true"
          />
          {refreshing ? "Refreshing…" : "Refresh"}
          </Button>
        </div>
      </div>

      {error && (
        <ErrorDisplay title="Token unavailable" message={error} onRetry={() => load(true)} />
      )}

      {loading ? (
        <CardSkeleton className="h-80" />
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
              description="When you join a queue, your digital token, live position and estimated waiting time will appear here."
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
    </div>
  );
}
