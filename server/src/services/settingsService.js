const SystemSettings = require("../models/SystemSettings");
const ApiError = require("../utils/ApiError");

/**
 * System settings (Phase 7). Singleton document, created with
 * defaults on first access so a fresh database works immediately.
 */

async function getSettings() {
  const settings = await SystemSettings.findOneAndUpdate(
    { key: "system" },
    { $setOnInsert: { key: "system" } },
    { returnDocument: 'after', upsert: true, setDefaultsOnInsert: true }
  );
  return settings;
}

/**
 * Joining flags without upserting the singleton (read paths such as
 * queue status / service summaries must not write). Missing document
 * means the schema defaults: joining on, maintenance off.
 */
async function getJoiningState() {
  const settings = await SystemSettings.findOne({ key: "system" }).select(
    "queueJoiningEnabled maintenanceMode"
  );
  return {
    queueJoiningEnabled: settings ? settings.queueJoiningEnabled : true,
    maintenanceMode: settings ? settings.maintenanceMode : false,
  };
}

async function getPublicSettings() {
  const settings = await getSettings();
  return settings.toPublicJSON();
}

const EDITABLE_FIELDS = [
  "appName",
  "defaultAverageServiceTime",
  "queueJoiningEnabled",
  "maintenanceMode",
];

async function updateSettings(updates) {
  const settings = await getSettings();
  for (const field of EDITABLE_FIELDS) {
    if (updates[field] !== undefined) settings[field] = updates[field];
  }
  if (updates.notificationPreferences) {
    for (const field of ["adminToasts", "staffToasts"]) {
      if (updates.notificationPreferences[field] !== undefined) {
        settings.notificationPreferences[field] =
          updates.notificationPreferences[field];
      }
    }
  }
  await settings.save(); // schema validation enforces ranges
  // Notify dashboards + public pages after the DB write succeeds.
  const realtime = require("../utils/emitQueueEvents");
  await realtime.emitSettingsUpdated(settings);
  return settings;
}

/**
 * Gate for joining a queue. Maintenance mode and the joining switch
 * block NEW tokens only; existing waiting/serving tokens keep
 * flowing through call/complete/skip/cancel.
 */
async function assertJoiningAllowed() {
  const settings = await getSettings();
  if (settings.maintenanceMode) {
    throw new ApiError(
      503,
      "QueueLess is under maintenance right now. New tokens are temporarily unavailable — please try again shortly."
    );
  }
  if (!settings.queueJoiningEnabled) {
    throw new ApiError(
      503,
      "Queue joining is currently paused by the administrator. Please try again later."
    );
  }
  return settings;
}

module.exports = {
  getSettings,
  getJoiningState,
  getPublicSettings,
  updateSettings,
  assertJoiningAllowed,
};
