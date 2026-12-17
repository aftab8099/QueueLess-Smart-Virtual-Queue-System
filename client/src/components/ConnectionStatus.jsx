import { Radio, WifiOff } from "lucide-react";
import useSocket from "../hooks/useSocket";

/**
 * Live connection indicator for the dashboard header (Phase 6).
 * Green "Live" when Socket.io is connected, amber "Reconnecting"
 * while it retries, slate "Offline" when there is no session/socket.
 */
export default function ConnectionStatus() {
  const { status } = useSocket();
  if (status === "connected") {
    return (
      <span
        className="inline-flex items-center gap-1.5 rounded-full bg-green-50 px-2.5 py-1 text-xs font-semibold text-green-700 ring-1 ring-inset ring-green-600/15 dark:bg-green-500/10 dark:text-green-300 dark:ring-green-400/20"
        title="Real-time updates are connected"
      >
        <span className="relative flex h-2 w-2">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-green-500 opacity-60" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-green-600" />
        </span>
        Live
      </span>
    );
  }
  if (status === "reconnecting") {
    return (
      <span
        className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700 ring-1 ring-inset ring-amber-600/20 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-400/20"
        title="Reconnecting to real-time updates"
      >
        <Radio className="h-3.5 w-3.5 animate-pulse" aria-hidden="true" />
        <span className="hidden sm:inline">Reconnecting</span>
      </span>
    );
  }
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600 ring-1 ring-inset ring-slate-500/10 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-400/10"
      title="Real-time updates are offline"
    >
      <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
      <span className="hidden sm:inline">Offline</span>
    </span>
  );
}
