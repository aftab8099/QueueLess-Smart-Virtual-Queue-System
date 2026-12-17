const mongoose = require("mongoose");

/**
 * Persistent in-app notification (Phase 8). One document per
 * recipient per event; dedupeKey (unique, sparse) prevents
 * duplicates when the same lifecycle event is processed twice.
 * Notifications survive logout/refresh — MongoDB is the store,
 * Socket.io only delivers them live.
 */
const NOTIFICATION_TYPES = [
  "queue_joined",
  "position_updated",
  "token_called",
  "token_completed",
  "token_cancelled",
  "token_skipped",
  "counter_changed",
  "announcement",
  "system",
];

const notificationSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    message: { type: String, required: true, trim: true, maxlength: 600 },
    type: { type: String, enum: NOTIFICATION_TYPES, default: "system" },
    isRead: { type: Boolean, default: false },
    relatedToken: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Token",
      default: null,
    },
    relatedAnnouncement: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Announcement",
      default: null,
    },
    dedupeKey: { type: String, default: undefined },
  },
  { timestamps: true }
);

notificationSchema.index({ user: 1, createdAt: -1 });
notificationSchema.index({ user: 1, isRead: 1 });
notificationSchema.index(
  { dedupeKey: 1 },
  { unique: true, sparse: true, name: "unique_notification_dedupe" }
);

notificationSchema.methods.toSafeJSON = function toSafeJSON() {
  return {
    id: this._id.toString(),
    title: this.title,
    message: this.message,
    type: this.type,
    isRead: this.isRead,
    relatedToken: this.relatedToken ? this.relatedToken.toString() : null,
    relatedAnnouncement: this.relatedAnnouncement
      ? this.relatedAnnouncement.toString()
      : null,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

module.exports = mongoose.model("Notification", notificationSchema);
module.exports.NOTIFICATION_TYPES = NOTIFICATION_TYPES;
