const mongoose = require("mongoose");

/**
 * A queueable service (Phase 4), e.g. Admission Office.
 * serviceCode is the stable unique code (ADM); tokenPrefix is what
 * appears on tokens (A-001). averageServiceTime (minutes) drives the
 * waiting-time estimate.
 */
const serviceSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Service name is required."],
      trim: true,
      minlength: [2, "Service name must be at least 2 characters long."],
      maxlength: [100, "Service name must be at most 100 characters long."],
    },
    description: {
      type: String,
      trim: true,
      maxlength: [500, "Description must be at most 500 characters long."],
      default: "",
    },
    serviceCode: {
      type: String,
      required: [true, "Service code is required."],
      unique: true,
      uppercase: true,
      trim: true,
      match: [/^[A-Z0-9]{2,10}$/, "Service code must be 2-10 letters or numbers."],
    },
    tokenPrefix: {
      type: String,
      uppercase: true,
      trim: true,
      match: [/^[A-Z]{1,3}$/, "Token prefix must be 1-3 uppercase letters."],
      default() {
        return (this.serviceCode || "Q").charAt(0);
      },
    },
    averageServiceTime: {
      type: Number,
      required: [true, "Average service time is required."],
      min: [1, "Average service time must be at least 1 minute."],
      max: [240, "Average service time must be at most 240 minutes."],
    },
    isActive: { type: Boolean, default: true },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
  },
  { timestamps: true }
);

serviceSchema.methods.toSafeJSON = function toSafeJSON() {
  return {
    id: this._id.toString(),
    name: this.name,
    description: this.description || "",
    serviceCode: this.serviceCode,
    tokenPrefix: this.tokenPrefix,
    averageServiceTime: this.averageServiceTime,
    isActive: this.isActive,
    createdBy: this.createdBy ? this.createdBy.toString() : null,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

module.exports = mongoose.model("Service", serviceSchema);
