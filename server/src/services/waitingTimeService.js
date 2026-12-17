/**
 * Waiting-time estimation (Phase 4).
 *
 * Estimated Waiting Time = people ahead × average service time.
 * The average comes from the Service document — never random.
 * The result is an estimate in whole minutes; 0 when nobody is ahead
 * (including for the token currently being served).
 */
function estimateWaitingTime(peopleAhead, averageServiceTime) {
  if (!peopleAhead || peopleAhead <= 0) return 0;
  return Math.round(peopleAhead * averageServiceTime);
}

module.exports = { estimateWaitingTime };
