require("dotenv").config();

const http = require("http");
const app = require("./app");
const { connectDB } = require("./config/db");
const { initSocket } = require("./socket");

const PORT = process.env.PORT || 5000;

async function startServer() {
  // Attempt the database connection first. If MongoDB is not
  // configured yet, connectDB logs a clear warning and the API
  // still starts so /api/health remains available during setup.
  const db = await connectDB();
  if (db.connected) {
    // Build/verify indexes (unique token + partial active-token
    // safeguards) and fail loudly if they cannot be created.
    const models = [
      require("./models/User"),
      require("./models/Service"),
      require("./models/Counter"),
      require("./models/Token"),
      require("./models/QueueSequence"),
      require("./models/Notification"),
      require("./models/Announcement"),
      require("./models/SystemSettings"),
    ];
    await Promise.all(models.map((m) => m.syncIndexes()));
    console.log("[QueueLess] Database indexes verified.");
    if (process.env.SEED_DEMO_ON_START === "true") {
      // One-time demo seeding for hosts without shell access.
      // Remove SEED_DEMO_ON_START and SEED_DEMO_* after first boot.
      const { seedDemoData } = require("./scripts/seedDemo");
      await seedDemoData();
    }
  }

  // REST + Socket.io share one HTTP server/port (Phase 6).
  const httpServer = http.createServer(app);
  initSocket(httpServer);

  // Graceful shutdown (Phase 9): stop accepting connections, let
  // in-flight requests finish, close MongoDB, then exit. A hard
  // timeout prevents a hung socket from blocking deploys forever.
  let shuttingDown = false;
  const shutdown = (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[QueueLess] ${signal} received, shutting down gracefully...`);
    const force = setTimeout(() => process.exit(1), 10000);
    force.unref();
    httpServer.close(async () => {
      try {
        const mongoose = require("mongoose");
        await mongoose.connection.close();
      } catch {
        /* connection may already be closed */
      }
      clearTimeout(force);
      process.exit(0);
    });
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("unhandledRejection", (reason) => {
    console.error("[QueueLess] Unhandled promise rejection:", reason);
  });
  process.on("uncaughtException", (error) => {
    console.error("[QueueLess] Uncaught exception:", error);
    shutdown("uncaughtException");
  });

  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`[QueueLess] API server running on http://localhost:${PORT}`);
    console.log(`[QueueLess] Health check: http://localhost:${PORT}/api/health`);
    console.log("[QueueLess] Socket.io real-time updates enabled.");
  });
}

startServer().catch((error) => {
  console.error("[QueueLess] Failed to start server:", error);
  process.exit(1);
});
