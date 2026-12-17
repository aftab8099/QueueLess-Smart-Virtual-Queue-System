/**
 * Queue date helper (Phase 4).
 * A "queue day" is the calendar date in QUEUE_TIMEZONE
 * (default Asia/Kolkata), formatted YYYY-MM-DD. Token numbering
 * resets when this date rolls over.
 */
function getQueueDate(date = new Date()) {
  const timeZone = process.env.QUEUE_TIMEZONE || "Asia/Kolkata";
  // en-CA yields YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

module.exports = { getQueueDate };
