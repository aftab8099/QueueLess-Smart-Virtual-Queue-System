import { useCallback, useEffect, useMemo, useState } from "react";
import { useOutletContext } from "react-router-dom";
import { ChevronLeft, ChevronRight, History } from "lucide-react";
import Button from "../../components/Button";
import Card, { CardHeader } from "../../components/Card";
import DataTable from "../../components/DataTable";
import EmptyState from "../../components/EmptyState";
import ErrorDisplay from "../../components/ErrorDisplay";
import { TokenStatusBadge } from "../../components/QueueProgress";
import { normalizeApiError } from "../../services/api";
import { fetchMyHistory } from "../../services/queueService";
import { formatDateTime } from "../../utils/formatDate";

const FILTERS = [
  { value: "all", label: "All" },
  { value: "waiting", label: "Waiting" },
  { value: "serving", label: "Serving" },
  { value: "completed", label: "Completed" },
  { value: "cancelled", label: "Cancelled" },
  { value: "skipped", label: "Skipped" },
];

const PAGE_SIZE = 10;

/**
 * Queue history (Phase 5): the signed-in user's own tokens from
 * GET /api/queue/my-history, with API-driven status filter and
 * pagination. Header search filters the current page.
 */
export default function HistoryPage() {
  const { search } = useOutletContext() || { search: "" };
  const [status, setStatus] = useState("all");
  const [page, setPage] = useState(1);
  const [tokens, setTokens] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await fetchMyHistory({ page, limit: PAGE_SIZE, status });
      setTokens(data.tokens || []);
      setPagination(data.pagination || null);
    } catch (err) {
      setError(
        normalizeApiError(err, "Could not load your history. Please try again.")
          .message
      );
    } finally {
      setLoading(false);
    }
  }, [page, status]);

  useEffect(() => {
    load();
  }, [load]);

  const visible = useMemo(() => {
    const query = (search || "").trim().toLowerCase();
    if (!query) return tokens;
    return tokens.filter((token) =>
      [
        token.tokenNumber,
        token.service && token.service.name,
        token.status,
        token.counter && token.counter.name,
      ]
        .filter(Boolean)
        .some((value) => value.toLowerCase().includes(query))
    );
  }, [tokens, search]);

  const columns = [
    {
      key: "tokenNumber",
      label: "Token",
      render: (row) => (
        <span className="font-semibold text-heading dark:text-white">
          {row.tokenNumber}
        </span>
      ),
    },
    {
      key: "service",
      label: "Service",
      render: (row) => (row.service ? row.service.name : "—"),
    },
    { key: "queueDate", label: "Queue Date" },
    {
      key: "joinedAt",
      label: "Joined",
      render: (row) => formatDateTime(row.joinedAt),
    },
    {
      key: "completedAt",
      label: "Completed",
      render: (row) => (row.completedAt ? formatDateTime(row.completedAt) : "—"),
    },
    {
      key: "status",
      label: "Status",
      render: (row) => <TokenStatusBadge status={row.status} />,
    },
    {
      key: "counter",
      label: "Counter",
      render: (row) => (row.counter ? row.counter.name : "—"),
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight text-heading dark:text-white">
          Queue History
        </h2>
        <p className="mt-1 text-sm text-body dark:text-slate-400">
          Every token you have taken, newest first.
        </p>
      </div>

      <div
        className="flex flex-wrap gap-2"
        role="tablist"
        aria-label="Filter history by status"
      >
        {FILTERS.map((filter) => (
          <button
            key={filter.value}
            type="button"
            role="tab"
            aria-selected={status === filter.value}
            onClick={() => {
              setStatus(filter.value);
              setPage(1);
            }}
            className={`h-10 rounded-lg px-4 text-sm font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
              status === filter.value
                ? "bg-primary text-white shadow-sm shadow-indigo-600/25"
                : "bg-surface text-body ring-1 ring-line hover:bg-slate-50 hover:text-heading dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700 dark:hover:bg-slate-800"
            }`}
          >
            {filter.label}
          </button>
        ))}
      </div>

      {error && (
        <ErrorDisplay title="History unavailable" message={error} onRetry={load} />
      )}

      <Card>
        <CardHeader
          title="Your tokens"
          description={
            pagination
              ? `${pagination.total} ${pagination.total === 1 ? "token" : "tokens"} in this view`
              : "Loading your tokens…"
          }
        />
        <div className="pb-2 pt-3">
          {loading ? (
            <div className="space-y-3 px-5 pb-5 sm:px-6" role="status" aria-label="Loading history">
              {[0, 1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-12 animate-pulse rounded-xl bg-slate-200/70 dark:bg-slate-800"
                />
              ))}
            </div>
          ) : visible.length === 0 ? (
            <EmptyState
              icon={History}
              title={
                search
                  ? "No tokens match your search"
                  : status === "all"
                    ? "No queue history yet"
                    : `No ${status} tokens`
              }
              description={
                search
                  ? "Try a different search term, or clear the header search."
                  : "Tokens you take will appear here with their final status."
              }
              action={
                !search &&
                status === "all" && (
                  <Button to="/dashboard/services">Join a Queue</Button>
                )
              }
            />
          ) : (
            <DataTable columns={columns} rows={visible} />
          )}
        </div>

        {pagination && pagination.totalPages > 1 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-4 dark:border-slate-800 sm:px-6">
            <p className="text-sm text-body dark:text-slate-400">
              Page {pagination.page} of {pagination.totalPages}
            </p>
            <div className="flex gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={page <= 1 || loading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                Previous
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={page >= pagination.totalPages || loading}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
