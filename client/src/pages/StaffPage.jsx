import { useCallback, useEffect, useMemo, useState } from "react";
import { useOutletContext } from "react-router-dom";
import {
  ArrowRight,
  CheckCircle2,
  MonitorSmartphone,
  PauseCircle,
  PlayCircle,
  QrCode,
  RefreshCw,
  SkipForward,
  Ticket,
  Users,
} from "lucide-react";
import Badge from "../components/Badge";
import Button from "../components/Button";
import Card, { CardHeader } from "../components/Card";
import DataTable from "../components/DataTable";
import EmptyState from "../components/EmptyState";
import ErrorDisplay from "../components/ErrorDisplay";
import { ConfirmModal, PageHeader } from "../components/FormControls";
import { TokenStatusBadge } from "../components/QueueProgress";
import QrScannerModal from "../components/QrScannerModal";
import { CardSkeleton } from "../components/Skeleton";
import StatCard from "../components/StatCard";
import { useToast } from "../context/ToastContext";
import { normalizeApiError } from "../services/api";
import { completeToken, pauseCounter, resumeCounter, skipToken } from "../services/queueService";
import { callNextToken, fetchMyQueue } from "../services/staffService";
import useQueueRealtime from "../hooks/useQueueRealtime";
import { formatDateTime } from "../utils/formatDate";

/**
 * Staff console (Phase 7) — only the assigned counter, resolved by
 * the backend. Call Next uses POST /api/staff/call-next (backend
 * selects the earliest waiting token; the frontend never picks).
 * Complete/Skip ask for confirmation, then call the existing REST
 * APIs. Live updates arrive via Socket.io counter events.
 */
export default function StaffPage() {
  const { search } = useOutletContext() || { search: "" };
  const { toastSuccess, toastError, toastInfo } = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyAction, setBusyAction] = useState("");
  const [confirm, setConfirm] = useState(null); // { type: complete|skip, token }
  const [scanOpen, setScanOpen] = useState(false);

  const load = useCallback(async (silent = false) => {
    if (!silent) {
      setLoading(true);
      setError("");
    }
    try {
      const queueData = await fetchMyQueue();
      setData(queueData);
      setError("");
    } catch (err) {
      if (!silent) {
        setError(normalizeApiError(err, "Could not load your counter queue.").message);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const refreshLive = useCallback(() => load(true), [load]);
  const { isLive } = useQueueRealtime(
    {
      "counter:queue_updated": refreshLive,
      "counter:token_called": refreshLive,
      "counter:token_completed": refreshLive,
      "counter:token_skipped": refreshLive,
      "counter:status_updated": refreshLive,
      "queue:status_updated": refreshLive,
      "staff:assignment_changed": refreshLive,
      "service:status_updated": refreshLive,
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

  const counter = data ? data.counter : null;
  const service = data ? data.service : null;
  const serving = data ? data.currentlyServing : null;
  const nextToken = data ? data.nextToken : null;
  const stats = data ? data.stats : null;
  const waitingList = useMemo(() => (data ? data.waitingList || [] : []), [data]);

  const rows = useMemo(() => {
    const query = (search || "").trim().toLowerCase();
    if (!query) return waitingList;
    return waitingList.filter((row) =>
      `${row.tokenNumber} ${row.customerName || ""}`.toLowerCase().includes(query)
    );
  }, [waitingList, search]);

  const runAction = async (action, fn, successMessage) => {
    if (busyAction) return false;
    setBusyAction(action);
    try {
      await fn();
      toastSuccess(successMessage);
      await load(true);
      return true;
    } catch (err) {
      toastError(normalizeApiError(err, "Action failed. Please try again.").message);
      await load(true);
      return false;
    } finally {
      setBusyAction("");
    }
  };

  const callNextDisabledReason = !counter
    ? ""
    : counter.status !== "active"
      ? `Counter is ${counter.status} — resume it to call tokens.`
      : serving
        ? "Complete or skip the current token first."
        : !nextToken
          ? "No one is waiting right now."
          : "";

  const handleCallNext = () => {
    if (callNextDisabledReason) {
      toastInfo(callNextDisabledReason);
      return;
    }
    runAction("call", async () => {
      const result = await callNextToken();
      return result;
    }, nextToken ? `Token ${nextToken.tokenNumber} called.` : "Next token called.");
  };

  const handleConfirm = async () => {
    if (!confirm) return;
    const { type, token } = confirm;
    const ok = await runAction(
      type,
      () => (type === "complete" ? completeToken(token.id) : skipToken(token.id)),
      type === "complete"
        ? `Token ${token.tokenNumber} completed.`
        : `Token ${token.tokenNumber} skipped.`
    );
    if (ok) setConfirm(null);
    else setConfirm(null);
  };

  const handlePauseResume = () => {
    if (!counter) return;
    const pausing = counter.status === "active";
    runAction(
      "pause",
      () => (pausing ? pauseCounter(counter.id) : resumeCounter(counter.id)),
      pausing ? "Counter paused. Waiting tokens are preserved." : "Counter resumed."
    );
  };

  const counterBadge = counter
    ? counter.status === "active"
      ? { tone: "green", label: "Counter open" }
      : counter.status === "paused"
        ? { tone: "amber", label: "Counter paused" }
        : { tone: "slate", label: "Counter inactive" }
    : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Staff Console"
        description={`Serve the queue from your assigned counter. ${isLive ? "Updates arrive live." : "Reconnecting to live updates…"}`}
        action={
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setScanOpen(true)}>
              <QrCode className="h-4 w-4" aria-hidden="true" />
              Scan QR
            </Button>
            <Button variant="secondary" onClick={() => load(true)} disabled={loading}>
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Refresh
            </Button>
          </div>
        }
      />

      {error && (
        <ErrorDisplay title="Counter queue unavailable" message={error} onRetry={() => load()} />
      )}

      {loading ? (
        <CardSkeleton className="h-72" />
      ) : !counter ? (
        <Card>
          <EmptyState
            icon={MonitorSmartphone}
            title="No counter assigned yet"
            description="Your administrator has not assigned you to a counter. Once assigned, your queue will appear here live."
          />
        </Card>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              icon={MonitorSmartphone}
              label="Assigned Counter"
              value={counter.counterCode}
              hint={`${counter.name} · ${service ? service.name : ""}`}
            />
            <StatCard
              icon={Users}
              label="Waiting Queue"
              value={stats ? stats.waitingCount : waitingList.length}
              hint={nextToken ? `Next: ${nextToken.tokenNumber}` : "Queue is empty"}
            />
            <StatCard
              icon={CheckCircle2}
              label="Completed Today"
              value={stats ? stats.completedToday : 0}
              hint="At this counter"
            />
            <StatCard
              icon={SkipForward}
              label="Skipped Today"
              value={stats ? stats.skippedToday : 0}
              hint="At this counter"
            />
          </div>

          <Card className="p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-primary dark:bg-indigo-500/10 dark:text-indigo-300">
                  <MonitorSmartphone className="h-6 w-6" aria-hidden="true" />
                </span>
                <div>
                  <h3 className="text-lg font-bold tracking-tight text-heading dark:text-white">
                    {counter.name} · {service ? service.name : "Service"}
                  </h3>
                  <p className="text-sm text-body dark:text-slate-400">
                    {waitingList.length} {waitingList.length === 1 ? "person" : "people"} waiting in this queue · {data.queueDate}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <Badge tone={counterBadge.tone} dot>{counterBadge.label}</Badge>
                {counter.status !== "inactive" && (
                  <Button variant="secondary" onClick={handlePauseResume} disabled={Boolean(busyAction)}>
                    {counter.status === "active" ? (
                      <><PauseCircle className="h-4 w-4" aria-hidden="true" />Pause counter</>
                    ) : (
                      <><PlayCircle className="h-4 w-4" aria-hidden="true" />Resume counter</>
                    )}
                  </Button>
                )}
              </div>
            </div>
          </Card>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card className="p-5 sm:p-6">
              <p className="text-sm font-semibold text-heading dark:text-white">Current Token</p>
              {serving ? (
                <>
                  <p className="mt-1 text-sm text-body dark:text-slate-400">
                    {service ? service.name : ""} · {serving.customerName} · called {formatDateTime(serving.calledAt)}
                  </p>
                  <div className="mt-3">
                    <TokenStatusBadge status={serving.status} />
                  </div>
                  <p className="mt-3 text-6xl font-extrabold tracking-tight text-heading dark:text-white">
                    {serving.tokenNumber}
                  </p>
                  <div className="mt-5 flex flex-wrap gap-3">
                    <Button
                      onClick={handleCallNext}
                      disabled={Boolean(busyAction) || Boolean(callNextDisabledReason)}
                      title={callNextDisabledReason || undefined}
                    >
                      {busyAction === "call" ? "Calling…" : "Call Next"}
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Button>
                    <Button
                      variant="secondary"
                      onClick={() => setConfirm({ type: "skip", token: serving })}
                      disabled={Boolean(busyAction)}
                    >
                      <SkipForward className="h-4 w-4" aria-hidden="true" />
                      Skip Token
                    </Button>
                    <Button
                      variant="success"
                      onClick={() => setConfirm({ type: "complete", token: serving })}
                      disabled={Boolean(busyAction)}
                    >
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      Complete
                    </Button>
                  </div>
                  {callNextDisabledReason && (
                    <p className="mt-3 text-sm text-body dark:text-slate-400">{callNextDisabledReason}</p>
                  )}
                </>
              ) : (
                <>
                  <p className="mt-1 text-sm text-body dark:text-slate-400">
                    No token is being served right now.
                  </p>
                  <p className="mt-3 text-6xl font-extrabold tracking-tight text-slate-300 dark:text-slate-700">
                    —
                  </p>
                  <div className="mt-5 flex flex-wrap items-center gap-3">
                    <Button
                      onClick={handleCallNext}
                      disabled={Boolean(busyAction) || Boolean(callNextDisabledReason)}
                      title={callNextDisabledReason || undefined}
                    >
                      {busyAction === "call" ? "Calling…" : "Call Next"}
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Button>
                    {callNextDisabledReason && (
                      <p className="text-sm text-body dark:text-slate-400">{callNextDisabledReason}</p>
                    )}
                  </div>
                </>
              )}
              <p className="mt-4 text-[13px] text-body dark:text-slate-500">
                Actions run through the backend and notify the customer instantly.
              </p>
            </Card>

            <Card className="p-5 sm:p-6">
              <p className="text-sm font-semibold text-heading dark:text-white">Next Token</p>
              {nextToken ? (
                <>
                  <p className="mt-1 text-sm text-body dark:text-slate-400">
                    The visitor who will be called next.
                  </p>
                  <p className="mt-3 text-6xl font-extrabold tracking-tight text-slate-300 dark:text-slate-600">
                    {nextToken.tokenNumber}
                  </p>
                  <div className="mt-5 grid grid-cols-2 gap-3">
                    <div className="rounded-xl bg-slate-50 p-3.5 dark:bg-slate-800/60">
                      <p className="text-xs font-semibold uppercase tracking-wide text-body dark:text-slate-400">Customer</p>
                      <p className="mt-1 font-semibold text-heading dark:text-white">{nextToken.customerName}</p>
                    </div>
                    <div className="rounded-xl bg-slate-50 p-3.5 dark:bg-slate-800/60">
                      <p className="text-xs font-semibold uppercase tracking-wide text-body dark:text-slate-400">Waiting For</p>
                      <p className="mt-1 font-semibold text-heading dark:text-white">{nextToken.waitingMinutes} min</p>
                    </div>
                  </div>
                </>
              ) : (
                <EmptyState
                  icon={Ticket}
                  title="Queue is empty"
                  description="When a customer joins this queue, their token will appear here live."
                />
              )}
            </Card>
          </div>

          <Card>
            <CardHeader
              title="Waiting Queue"
              description="Visitors waiting for this counter, in order. The next token is highlighted."
              action={<Badge tone="indigo">{waitingList.length} waiting</Badge>}
            />
            {rows.length === 0 ? (
              <EmptyState
                icon={Users}
                title={waitingList.length ? "No matches for your search" : "No one is waiting"}
                description={
                  waitingList.length
                    ? "Try a different token number or customer name."
                    : "New joins will appear here instantly."
                }
              />
            ) : (
              <div className="pt-2">
                <DataTable
                  columns={[
                    { key: "position", label: "Position", render: (row) => `#${row.position}` },
                    {
                      key: "token",
                      label: "Token",
                      render: (row) => (
                        <span className="flex items-center gap-2">
                          <span className="font-semibold">{row.tokenNumber}</span>
                          {row.position === 1 && <Badge tone="indigo">Next</Badge>}
                        </span>
                      ),
                    },
                    { key: "customer", label: "Customer", render: (row) => row.customerName },
                    { key: "joined", label: "Joined At", render: (row) => formatDateTime(row.joinedAt) },
                    {
                      key: "wait",
                      label: "Est. Wait",
                      render: (row) => `${row.estimatedWaitingTime} min`,
                    },
                    { key: "status", label: "Status", render: (row) => <TokenStatusBadge status={row.status} /> },
                    {
                      key: "actions",
                      label: "",
                      align: "right",
                      render: (row) => (
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={Boolean(busyAction)}
                          onClick={() => setConfirm({ type: "skip", token: row })}
                        >
                          Skip
                        </Button>
                      ),
                    },
                  ]}
                  rows={rows}
                />
              </div>
            )}
          </Card>
        </>
      )}

      <QrScannerModal open={scanOpen} onClose={() => setScanOpen(false)} />
      <ConfirmModal
        open={Boolean(confirm)}
        onClose={() => setConfirm(null)}
        onConfirm={handleConfirm}
        busy={Boolean(busyAction)}
        danger={confirm ? confirm.type === "skip" : false}
        title={
          confirm
            ? confirm.type === "complete"
              ? `Complete token ${confirm.token.tokenNumber}?`
              : `Skip token ${confirm.token.tokenNumber}?`
            : ""
        }
        description={
          confirm
            ? confirm.type === "complete"
              ? "The customer will be notified that their service is complete and the queue will move forward."
              : "The token leaves the queue permanently and the customer is notified to rejoin if they still need service."
            : ""
        }
        confirmLabel={confirm && confirm.type === "complete" ? "Complete Token" : "Skip Token"}
      />
    </div>
  );
}
