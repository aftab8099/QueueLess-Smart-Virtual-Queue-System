const mongoose = require("mongoose");

/**
 * Admin system announcement (Phase 8). Audience semantics:
 * - "all": every account with role "user".
 * - "service": customers holding an active (waiting/serving)
 *   token in that service today.
 * Delivery creates persistent Notification documents (deduped per
 * announcement + recipient) and pushes them live via Socket.io.
 * Deactivating stops future delivery; history is kept.
 */
const announcementSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 120 },
    message: { type: String, required: true, trim: true, maxlength: 600 },
    audience: { type: String, enum: ["all", "service"], default: "all" },
    service: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Service",
      default: null,
    },
    isActive: { type: Boolean, default: true },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    recipientCount: { type: Number, default: 0 },
  },
  { timestamps: true }
);

announcementSchema.index({ createdAt: -1 });

module.exports = mongoose.model("Announcement", announcementSchema);
