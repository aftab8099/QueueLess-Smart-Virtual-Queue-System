/**
 * Waiting-time estimation (Phase 4, polish).
 *
 * Estimated Waiting Time = people ahead × average service time.
 * The average comes from the Service document — never random.
 * The result is an estimate in whole minutes:
 * - 0 only when nobody is ahead (next in line / being served);
 * - at least 1 whenever someone IS ahead, so a waiting token with
 *   people in front of it never shows a misleading "0 min" (this
 *   also covers sub-minute effective averages rounding down).
 * Callers that cannot honestly estimate (queue closed / no active
 * counter) return null instead of calling this — see queueService.
 */
function estimateWaitingTime(peopleAhead, averageServiceTime) {
  if (!peopleAhead || peopleAhead <= 0) return 0;
  const minutes = Math.round(peopleAhead * (averageServiceTime || 0));
  return Math.max(1, minutes);
}

module.exports = { estimateWaitingTime };
