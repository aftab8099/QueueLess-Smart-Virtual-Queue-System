/**
 * Honest estimated-wait label from a backend minute estimate.
 * The backend returns 0 when nobody is ahead (or the estimate
 * rounds below a minute) — that must never render as "0 min",
 * which reads as a promise of instant service. Missing/invalid
 * values render as "—" rather than a fabricated number.
 */
export function formatEstimatedWait(minutes) {
  if (minutes === null || minutes === undefined) return "—";
  const value = Number(minutes);
  if (!Number.isFinite(value) || value < 0) return "—";
  if (value < 1) return "<1 min";
  const rounded = Math.round(value);
  return `${rounded} min`;
}

/** Long form for sentences: "Estimated wait: <1 minute". */
export function formatEstimatedWaitLong(minutes) {
  if (minutes === null || minutes === undefined) return "—";
  const value = Number(minutes);
  if (!Number.isFinite(value) || value < 0) return "—";
  if (value < 1) return "<1 minute";
  const rounded = Math.round(value);
  return `${rounded} ${rounded === 1 ? "minute" : "minutes"}`;
}
