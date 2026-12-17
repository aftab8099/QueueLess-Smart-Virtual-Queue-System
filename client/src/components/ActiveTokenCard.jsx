import { useState } from "react";
import { CalendarDays, Clock3, Download, MapPin, QrCode, Ticket, Users, XCircle } from "lucide-react";
import Button from "./Button";
import Card from "./Card";
import Modal from "./Modal";
import QueueProgress, { TokenStatusBadge } from "./QueueProgress";
import { useToast } from "../context/ToastContext";
import { normalizeApiError } from "../services/api";
import { cancelToken } from "../services/queueService";
import { formatDateTime } from "../utils/formatDate";

function Detail({ icon: Icon, label, value }) {
  return (
    <div className="rounded-xl bg-app-bg px-3.5 py-3 dark:bg-slate-800/60">
      <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-body dark:text-slate-400">
        <Icon className="h-3.5 w-3.5" aria-hidden="true" />
        {label}
      </p>
      <p className="mt-1 truncate text-sm font-semibold text-heading dark:text-white">
        {value}
      </p>
    </div>
  );
}

/**
 * Premium digital token card (Phase 5) — every value is real backend
 * data. Cancellation asks for confirmation, waits for the backend,
 * and only then updates the UI via onChanged.
 */
export default function ActiveTokenCard({ token, onChanged }) {
  const { toastSuccess, toastError } = useToast();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const handleCancel = async () => {
    if (cancelling) return;
    setCancelling(true);
    try {
      await cancelToken(token.id);
      setConfirmOpen(false);
      toastSuccess(`Token ${token.tokenNumber} has been cancelled.`);
      if (onChanged) await onChanged();
    } catch (error) {
      const normalized = normalizeApiError(
        error,
        "Could not cancel your token. Please try again."
      );
      toastError(normalized.message);
      setConfirmOpen(false);
      if (onChanged) await onChanged();
    } finally {
      setCancelling(false);
    }
  };

  return (
    <Card className="overflow-hidden">
      <div className="bg-gradient-to-r from-primary to-secondary px-5 py-4 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-indigo-100">
            <Ticket className="h-4 w-4" aria-hidden="true" />
            Your Token
          </p>
          <TokenStatusBadge status={token.status} className="bg-white/95" />
        </div>
        <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
          <p className="text-5xl font-extrabold tracking-tight text-white">
            {token.tokenNumber}
          </p>
          <p className="pb-1 text-right text-sm font-medium text-indigo-100">
            {token.service ? token.service.name : "Service"}
            <span className="block text-xs text-indigo-200">
              {token.service ? token.service.serviceCode : ""} · {token.queueDate}
            </span>
          </p>
        </div>
      </div>

      <div className="space-y-5 px-5 py-5 sm:px-6">
        <QueueProgress token={token} />

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Detail
            icon={Users}
            label="Position"
            value={
              token.status === "serving"
                ? "Being served"
                : token.position
                  ? `#${token.position}`
                  : "—"
            }
          />
          <Detail
            icon={Users}
            label="People ahead"
            value={token.peopleAhead === null ? "—" : String(token.peopleAhead)}
          />
          <Detail
            icon={Clock3}
            label="Estimated wait"
            value={
              token.status === "serving"
                ? "Now"
                : `${token.estimatedWaitingTime} min (estimate)`
            }
          />
          <Detail
            icon={MapPin}
            label="Counter"
            value={token.counter ? token.counter.name : "Assigned when called"}
          />
          <Detail icon={CalendarDays} label="Queue date" value={token.queueDate} />
          <Detail icon={Clock3} label="Joined at" value={formatDateTime(token.joinedAt)} />
          <Detail
            icon={Ticket}
            label="Now serving"
            value={
              token.nowServing && token.nowServing.length
                ? token.nowServing.join(", ")
                : "—"
            }
          />
          <Detail icon={Ticket} label="Token prefix" value={token.tokenPrefix} />
        </div>

        {token.qr && token.qr.imageDataUrl && (
          <div className="flex flex-col items-center gap-4 rounded-2xl border border-dashed border-line bg-app-bg px-5 py-5 dark:border-slate-800 dark:bg-slate-800/40 sm:flex-row sm:items-center">
            <img
              src={token.qr.imageDataUrl}
              alt={`QR code for token ${token.tokenNumber}`}
              className="h-36 w-36 shrink-0 rounded-xl bg-white p-1.5 ring-1 ring-line dark:ring-slate-700"
              width={144}
              height={144}
            />
            <div className="min-w-0 flex-1 text-center sm:text-left">
              <p className="flex items-center justify-center gap-2 text-sm font-bold text-heading dark:text-white sm:justify-start">
                <QrCode className="h-4 w-4 text-primary" aria-hidden="true" />
                Show this QR at the counter
              </p>
              <p className="mt-1 text-sm leading-relaxed text-body dark:text-slate-400">
                Token {token.tokenNumber}
                {token.service ? ` · ${token.service.name}` : ""} · {token.queueDate} ·{" "}
                {token.status === "serving" ? "Now serving" : "Waiting"}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-body dark:text-slate-500">
                Staff scan this code to verify your token. Keep it private — it
                works only for this token, today.
                {token.estimateBasis
                  ? ` Waiting estimate uses the ${token.estimateBasis} service time and is not an exact promise.`
                  : ""}
              </p>
              <div className="mt-3 flex justify-center sm:justify-start">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    const link = document.createElement("a");
                    link.href = token.qr.imageDataUrl;
                    link.download = `queueless-${token.tokenNumber}-qr.png`;
                    document.body.appendChild(link);
                    link.click();
                    link.remove();
                  }}
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  Download QR (PNG)
                </Button>
              </div>
            </div>
          </div>
        )}

        {token.status === "waiting" && (
          <div className="flex flex-wrap justify-end gap-2 border-t border-dashed border-line pt-4 dark:border-slate-800">
            <Button
              variant="danger"
              onClick={() => setConfirmOpen(true)}
              disabled={cancelling}
            >
              <XCircle className="h-4 w-4" aria-hidden="true" />
              Cancel Token
            </Button>
          </div>
        )}
        {token.status === "serving" && (
          <p className="border-t border-dashed border-line pt-4 text-sm font-medium text-primary dark:border-slate-800 dark:text-indigo-300">
            Your token is being served
            {token.counter ? ` at ${token.counter.name}` : ""}. Please proceed to
            the counter.
          </p>
        )}
      </div>

      <Modal
        open={confirmOpen}
        onClose={() => !cancelling && setConfirmOpen(false)}
        title={`Cancel token ${token.tokenNumber}?`}
        description="You will lose your place in this queue. You can join again later, but you will receive a new token at the end of the queue."
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setConfirmOpen(false)}
              disabled={cancelling}
            >
              Keep my token
            </Button>
            <Button variant="danger" onClick={handleCancel} disabled={cancelling}>
              {cancelling ? "Cancelling…" : "Yes, cancel token"}
            </Button>
          </>
        }
      />
    </Card>
  );
}
