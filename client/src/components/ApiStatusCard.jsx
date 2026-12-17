import { Activity, CheckCircle2, Database, Server } from "lucide-react";
import LoadingState from "./LoadingState";
import ErrorDisplay from "./ErrorDisplay";
import { formatDateTime } from "../utils/formatDate";

const DATABASE_LABELS = {
  connected: { text: "Connected", classes: "bg-emerald-100 text-emerald-700" },
  disconnected: { text: "Disconnected", classes: "bg-red-100 text-red-700" },
  not_configured: {
    text: "Not configured yet",
    classes: "bg-amber-100 text-amber-700",
  },
};

/**
 * Live system-status card. Shows the real result of the backend
 * health check — loading, connected (with database state), or error.
 */
export default function ApiStatusCard({ status, data, error, onRetry }) {
  return (
    <section
      aria-label="System status"
      className="w-full rounded-2xl border border-slate-200 bg-white p-6 shadow-xl shadow-slate-200/60"
    >
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
          <Activity className="h-5 w-5 text-indigo-600" aria-hidden="true" />
          System Status
        </h2>
        <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700">
          Live health check
        </span>
      </div>

      <div className="mt-5">
        {status === "loading" && (
          <LoadingState message="Checking API connection…" />
        )}

        {status === "error" && (
          <ErrorDisplay
            title="API connection failed"
            message={error}
            onRetry={onRetry}
          />
        )}

        {status === "connected" && data && (
          <div className="space-y-4">
            <div className="flex items-center gap-3 rounded-xl bg-emerald-50 px-4 py-3">
              <span className="relative flex h-3 w-3">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
                <span className="relative inline-flex h-3 w-3 rounded-full bg-emerald-500" />
              </span>
              <div>
                <p className="flex items-center gap-1.5 text-sm font-semibold text-emerald-800">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  API Connected
                </p>
                <p className="text-xs text-emerald-700">{data.message}</p>
              </div>
            </div>

            <dl className="space-y-3 text-sm">
              <div className="flex items-center justify-between gap-4">
                <dt className="flex items-center gap-2 text-slate-500">
                  <Server className="h-4 w-4" aria-hidden="true" />
                  Backend
                </dt>
                <dd className="font-medium text-slate-900">Express API</dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="flex items-center gap-2 text-slate-500">
                  <Database className="h-4 w-4" aria-hidden="true" />
                  MongoDB
                </dt>
                <dd>
                  <span
                    className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                      (DATABASE_LABELS[data.database] || DATABASE_LABELS.disconnected)
                        .classes
                    }`}
                  >
                    {
                      (DATABASE_LABELS[data.database] || DATABASE_LABELS.disconnected)
                        .text
                    }
                  </span>
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 border-t border-slate-100 pt-3">
                <dt className="text-slate-500">Last checked</dt>
                <dd className="text-right font-medium text-slate-900">
                  {formatDateTime(data.timestamp)}
                </dd>
              </div>
            </dl>
          </div>
        )}
      </div>
    </section>
  );
}
