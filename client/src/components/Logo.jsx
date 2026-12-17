import { Link } from "react-router-dom";
import { Ticket } from "lucide-react";
import { useSettings } from "../context/SettingsContext";

/**
 * Brand mark + wordmark. The name comes from system settings
 * (Phase 7, default "QueueLess" with the two-tone wordmark).
 */
export default function Logo({ to = "/", compact = false, dark = false }) {
  const { appName } = useSettings();
  return (
    <Link
      to={to}
      className="inline-flex items-center gap-2.5"
      aria-label={`${appName} home`}
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-primary to-violet-500 text-white shadow-sm shadow-indigo-600/30">
        <Ticket className="h-5 w-5" aria-hidden="true" />
      </span>
      {!compact && (
        <span
          className={`text-lg font-bold tracking-tight ${
            dark ? "text-white" : "text-heading dark:text-white"
          }`}
        >
          {appName === "QueueLess" ? (
            <>
              Queue<span className="text-secondary">Less</span>
            </>
          ) : (
            appName
          )}
        </span>
      )}
    </Link>
  );
}
