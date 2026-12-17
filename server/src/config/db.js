const mongoose = require("mongoose");

/**
 * Tracks whether a MongoDB URI was configured at all, so the health
 * endpoint can honestly report "not_configured" instead of pretending
 * a connection exists.
 */
let databaseConfigured = false;

const PLACEHOLDER_VALUES = ["", "your_mongodb_connection_string"];

/**
 * Connect to MongoDB using the MONGODB_URI environment variable.
 *
 * Behaviour:
 * - If MONGODB_URI is missing or still the placeholder, log a clear
 *   warning and return without crashing. The API keeps running so the
 *   health endpoint stays available during setup.
 * - If a URI is provided, attempt to connect and log the result.
 * - Connection failures are logged loudly (never silently) but do not
 *   take the API down; the health endpoint reports the real status.
 */
async function connectDB() {
  const uri = (process.env.MONGODB_URI || "").trim();

  if (PLACEHOLDER_VALUES.includes(uri)) {
    databaseConfigured = false;
    console.warn(
      "[QueueLess] WARNING: MONGODB_URI is not configured. " +
        "The API will run without a database connection. " +
        "Set MONGODB_URI in server/.env to enable MongoDB."
    );
    return { connected: false, status: "not_configured" };
  }

  databaseConfigured = true;

  try {
    const connection = await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 10000,
    });
    console.log(
      `[QueueLess] MongoDB connected: ${connection.connection.host}`
    );
    return { connected: true, status: "connected" };
  } catch (error) {
    console.error(
      `[QueueLess] ERROR: MongoDB connection failed: ${error.message}`
    );
    console.error(
      "[QueueLess] The API will keep running; check MONGODB_URI in server/.env."
    );
    return { connected: false, status: "disconnected" };
  }
}

/**
 * Current database status for health reporting.
 * Returns "connected" | "disconnected" | "not_configured".
 */
function getDatabaseStatus() {
  if (!databaseConfigured) {
    return "not_configured";
  }
  // Mongoose readyState: 0 = disconnected, 1 = connected,
  // 2 = connecting, 3 = disconnecting.
  return mongoose.connection.readyState === 1
    ? "connected"
    : "disconnected";
}

module.exports = { connectDB, getDatabaseStatus };
