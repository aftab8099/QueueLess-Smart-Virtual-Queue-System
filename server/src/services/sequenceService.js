const QueueSequence = require("../models/QueueSequence");

/**
 * Atomic token sequence allocation (Phase 4).
 *
 * A single findOneAndUpdate with $inc is atomic in MongoDB, so
 * simultaneous join requests each receive a distinct sequence
 * number without needing multi-document transactions (which a
 * standalone MongoDB cannot run). The unique indexes on Token are
 * the final safeguard.
 */
async function allocateSequence(serviceId, queueDate) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const doc = await QueueSequence.findOneAndUpdate(
        { service: serviceId, queueDate },
        { $inc: { lastSequence: 1 } },
        { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
      );
      return doc.lastSequence;
    } catch (error) {
      // Two simultaneous upserts can race to insert the sequence
      // document; the loser gets a duplicate-key error and retries,
      // by which time the document exists and $inc applies cleanly.
      if (error.code === 11000 && attempt < 2) continue;
      throw error;
    }
  }
  throw new Error("Could not allocate a token sequence number.");
}

/** A-001, A-002, ... A-1000 (padding is a minimum width). */
function formatTokenNumber(prefix, sequenceNumber) {
  return `${prefix}-${String(sequenceNumber).padStart(3, "0")}`;
}

module.exports = { allocateSequence, formatTokenNumber };
