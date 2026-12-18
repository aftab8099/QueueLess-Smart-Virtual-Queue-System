import { useCallback, useEffect, useMemo, useState } from "react";
import { useOutletContext } from "react-router-dom";
import { Plus, Ticket } from "lucide-react";
import ActiveTokenCard from "../../components/ActiveTokenCard";
import Button from "../../components/Button";
import Card from "../../components/Card";
import EmptyState from "../../components/EmptyState";
import ErrorDisplay from "../../components/ErrorDisplay";
import { CardSkeleton } from "../../components/Skeleton";
import { normalizeApiError } from "../../services/api";
import { fetchMyActiveTokens } from "../../services/queueService";
import useQueueRealtime from "../../hooks/useQueueRealtime";

/**
 * My Tokens (Phase 5): every active token the signed-in user holds
 * today, from the real backend. Header search filters the list.
 */
export default function TokensPage() {
  const { search } = useOutletContext() || { search: "" };
  const [activeTokens, setActiveTokens] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async (silent = false) => {
    if (!silent) {
      setLoading(true);
      setError("");
    }
    try {
      const data = await fetchMyActiveTokens();
      setActiveTokens(data.activeTokens || []);
    } catch (err) {
      if (!silent) {
        setError(
          normalizeApiError(err, "Could not load your tokens. Please try again.")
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

  // Same live updates as Overview/My Token so positions and waits
  // here never diverge from the other pages. REST stays authoritative.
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

  const visible = useMemo(() => {
    const query = (search || "").trim().toLowerCase();
    if (!query) return activeTokens;
    return activeTokens.filter((token) =>
      [token.tokenNumber, token.service && token.service.name, token.status]
        .filter(Boolean)
        .some((value) => value.toLowerCase().includes(query))
    );
  }, [activeTokens, search]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-heading dark:text-white">
            My Tokens
          </h2>
          <p className="mt-1 text-sm text-body dark:text-slate-400">
            {activeTokens.length === 0
              ? "Your active queue tokens will appear here."
              : `You have ${activeTokens.length} active ${
                  activeTokens.length === 1 ? "token" : "tokens"
                } today.`}
          </p>
        </div>
        <Button to="/dashboard/services">
          <Plus className="h-4 w-4" aria-hidden="true" />
          Join a Queue
        </Button>
      </div>

      {error && (
        <ErrorDisplay title="Tokens unavailable" message={error} onRetry={() => load()} />
      )}

      {loading ? (
        <CardSkeleton className="h-72" />
      ) : visible.length > 0 ? (
        <div className="space-y-4">
          {visible.map((token) => (
            <ActiveTokenCard key={token.id} token={token} onChanged={() => load(true)} />
          ))}
        </div>
      ) : (
        !error && (
          <Card>
            <EmptyState
              icon={Ticket}
              title={search ? "No tokens match your search" : "No active tokens"}
              description={
                search
                  ? "Try a different search term."
                  : "Join a queue to receive your first digital token."
              }
              action={
                !search && (
                  <Button to="/dashboard/services">
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Join a Queue
                  </Button>
                )
              }
            />
          </Card>
        )
      )}
    </div>
  );
}
