const mongoose = require("mongoose");

/**
 * Atomic sequence counter per service per queueDate (Phase 4).
 * Token numbers are allocated with a single atomic
 * findOneAndUpdate($inc) on this document, which is safe under
 * concurrency on a standalone MongoDB — no multi-document
 * transaction is required. A new queueDate gets a fresh document,
 * so numbering resets daily.
 */
const queueSequenceSchema = new mongoose.Schema(
  {
    service: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Service",
      required: true,
    },
    queueDate: { type: String, required: true },
    lastSequence: { type: Number, default: 0 },
  },
  { timestamps: true }
);

queueSequenceSchema.index(
  { service: 1, queueDate: 1 },
  { unique: true, name: "unique_sequence_doc_per_service_day" }
);

module.exports = mongoose.model("QueueSequence", queueSequenceSchema);
