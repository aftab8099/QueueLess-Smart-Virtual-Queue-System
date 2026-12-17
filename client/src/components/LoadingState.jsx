import { LoaderCircle } from "lucide-react";

/**
 * Reusable loading indicator with an accessible status message.
 */
export default function LoadingState({ message = "Loading…" }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-center gap-3 text-slate-600"
    >
      <LoaderCircle className="h-5 w-5 animate-spin text-indigo-600" aria-hidden="true" />
      <span className="text-sm font-medium">{message}</span>
    </div>
  );
}
