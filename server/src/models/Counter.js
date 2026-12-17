const mongoose = require("mongoose");

/**
 * A physical service counter (Phase 4). Each counter serves one
 * service, may have one assigned staff member, and can serve at most
 * one token at a time (currentToken). A staff member can be assigned
 * to only one counter at a time — enforced by the partial unique
 * index below as well as service-layer checks.
 */
const counterSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Counter name is required."],
      trim: true,
      minlength: [2, "Counter name must be at least 2 characters long."],
      maxlength: [100, "Counter name must be at most 100 characters long."],
    },
    counterCode: {
      type: String,
      required: [true, "Counter code is required."],
      unique: true,
      uppercase: true,
      trim: true,
      match: [/^[A-Z0-9]{1,10}$/, "Counter code must be 1-10 letters or numbers."],
    },
    service: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Service",
      required: [true, "Counter service is required."],
      index: true,
    },
    assignedStaff: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    status: {
      type: String,
      enum: ["active", "inactive", "paused"],
      default: "active",
    },
    currentToken: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Token",
      default: null,
    },
  },
  { timestamps: true }
);

// One counter per staff member (unassigned counters are excluded).
counterSchema.index(
  { assignedStaff: 1 },
  {
    unique: true,
    partialFilterExpression: { assignedStaff: { $type: "objectId" } },
    name: "one_counter_per_staff",
  }
);

module.exports = mongoose.model("Counter", counterSchema);
