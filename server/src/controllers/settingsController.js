const settingsService = require("../services/settingsService");

/** Public system settings (Phase 7) — app name + joining flags. */
async function getPublicSettings(req, res, next) {
  try {
    const settings = await settingsService.getPublicSettings();
    res.json({
      success: true,
      message: "Public settings fetched successfully",
      data: { settings },
    });
  } catch (error) {
    next(error);
  }
}

module.exports = { getPublicSettings };
