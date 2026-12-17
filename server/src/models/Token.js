const mongoose = require("mongoose");

/**
 * A queue token (Phase 4). Numbering is per service per queueDate
 * (e.g. A-001, A-002 for Admission today; resets tomorrow).
 * position / estimatedWaitingTime are stored snapshots refreshed on
 * status changes, but API responses always recompute them live.
 */
const tokenSchema = new mongoose.Schema(
  {
    tokenNumber: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
    },
    tokenPrefix: { type: String, required: true, uppercase: true, trim: true },
    sequenceNumber: { type: Number, required: true, min: 1 },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    service: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Service",
      required: true,
    },
    counter: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Counter",
      default: null,
    },
    queueDate: {
      type: String,
      required: true,
      match: [/^\d{4}-\d{2}-\d{2}$/, "queueDate must be YYYY-MM-DD."],
    },
    status: {
      type: String,
      enum: ["waiting", "serving", "completed", "cancelled", "skipped"],
      default: "waiting",
    },
    position: { type: Number, default: null },
    estimatedWaitingTime: { type: Number, default: 0 },
    // Queue size ahead of this token at join time (Phase 5). Used to
    // derive an honest progress percentage from real queue movement:
    // progress = (initialPeopleAhead - peopleAhead) / initialPeopleAhead.
    initialPeopleAhead: { type: Number, default: null },
    initialPosition: { type: Number, default: null },
    // QR verification (Phase 8). Only the SHA-256 hash of the QR
    // code is stored; the code itself is derived server-side via
    // HMAC (see services/qrService.js) and never persisted or
    // exposed to anyone except the token owner.
    qrTokenHash: { type: String, default: null, select: false },
    qrIssuedAt: { type: Date, default: null },
    qrVerifiedAt: { type: Date, default: null },
    qrVerificationCount: { type: Number, default: 0 },
    joinedAt: { type: Date, default: Date.now },
    calledAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
    skippedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

// Final duplicate-prevention safeguards.
tokenSchema.index(
  { service: 1, queueDate: 1, sequenceNumber: 1 },
  { unique: true, name: "unique_sequence_per_service_day" }
);
tokenSchema.index(
  { service: 1, queueDate: 1, tokenNumber: 1 },
  { unique: true, name: "unique_token_number_per_service_day" }
);
// One ACTIVE (waiting/serving) token per user per service per day.
tokenSchema.index(
  { user: 1, service: 1, queueDate: 1 },
  {
    unique: true,
    partialFilterExpression: { status: { $in: ["waiting", "serving"] } },
    name: "one_active_token_per_user_service_day",
  }
);
// Position / queue-order queries.
tokenSchema.index({ service: 1, queueDate: 1, status: 1, sequenceNumber: 1 });
// User history.
tokenSchema.index({ user: 1, joinedAt: -1 });

module.exports = mongoose.model("Token", tokenSchema);
