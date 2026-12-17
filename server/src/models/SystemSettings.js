const mongoose = require("mongoose");

/**
 * System settings singleton (Phase 7). Exactly one document with
 * key "system" exists; settingsService creates it with defaults on
 * first read. Every field is enforced by the backend:
 * - appName: shown in the frontend shell/landing (public settings).
 * - defaultAverageServiceTime: used when an admin creates a service
 *   without an average service time.
 * - queueJoiningEnabled / maintenanceMode: when joining is off or
 *   maintenance is on, POST /api/queue/join returns 503. Existing
 *   waiting/serving tokens are unaffected.
 * - notificationPreferences: gates admin/staff live toast popups in
 *   the frontend (socket events themselves are always delivered so
 *   dashboards stay correct).
 */
const systemSettingsSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, default: "system" },
    appName: {
      type: String,
      trim: true,
      minlength: [2, "Application name must be at least 2 characters."],
      maxlength: [60, "Application name must be at most 60 characters."],
      default: "QueueLess",
    },
    defaultAverageServiceTime: {
      type: Number,
      min: [1, "Default average service time must be at least 1 minute."],
      max: [240, "Default average service time must be at most 240 minutes."],
      default: 10,
    },
    queueJoiningEnabled: { type: Boolean, default: true },
    maintenanceMode: { type: Boolean, default: false },
    notificationPreferences: {
      adminToasts: { type: Boolean, default: true },
      staffToasts: { type: Boolean, default: true },
    },
  },
  { timestamps: true }
);

systemSettingsSchema.methods.toSafeJSON = function toSafeJSON() {
  return {
    appName: this.appName,
    defaultAverageServiceTime: this.defaultAverageServiceTime,
    queueJoiningEnabled: this.queueJoiningEnabled,
    maintenanceMode: this.maintenanceMode,
    notificationPreferences: {
      adminToasts: this.notificationPreferences.adminToasts,
      staffToasts: this.notificationPreferences.staffToasts,
    },
    updatedAt: this.updatedAt,
  };
};

/** Public subset — safe for unauthenticated visitors. */
systemSettingsSchema.methods.toPublicJSON = function toPublicJSON() {
  return {
    appName: this.appName,
    queueJoiningEnabled: this.queueJoiningEnabled,
    maintenanceMode: this.maintenanceMode,
  };
};

module.exports = mongoose.model("SystemSettings", systemSettingsSchema);
