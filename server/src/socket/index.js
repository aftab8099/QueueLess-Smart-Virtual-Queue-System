const { Server } = require("socket.io");
const socketAuth = require("./socketAuth");
const { getAutoRooms, canJoinRoom } = require("./socketRooms");
const { EVENTS } = require("./socketEvents");
const { initRealtime } = require("../services/realtimeService");

const KNOWN_CLIENT_EVENTS = new Set([EVENTS.ROOM_JOIN, EVENTS.ROOM_LEAVE]);

/**
 * Socket.io server setup (Phase 6). Attached to the same HTTP
 * server as Express so REST and WebSockets share one port.
 * Every connection is authenticated from the HttpOnly cookie;
 * rooms are joined server-side from the verified session.
 */
function initSocket(httpServer) {
  const clientUrl = process.env.CLIENT_URL || "http://localhost:5173";
  const io = new Server(httpServer, {
    cors: {
      origin: clientUrl,
      credentials: true,
      methods: ["GET", "POST"],
    },
    transports: ["websocket", "polling"],
  });

  io.use(socketAuth);
  initRealtime(io);

  io.on("connection", async (socket) => {
    const user = socket.data.user;
    try {
      const autoRooms = await getAutoRooms(user);
      for (const room of autoRooms) socket.join(room);
      socket.emit(EVENTS.SOCKET_READY, {
        event: EVENTS.SOCKET_READY,
        timestamp: new Date().toISOString(),
        user: { id: user.id, role: user.role },
        rooms: autoRooms,
      });
    } catch (error) {
      console.error("[QueueLess] socket room setup failed:", error.message);
    }

    // Client-requested room joins are strictly validated against
    // the database; the ack tells the client exactly what happened.
    socket.on(EVENTS.ROOM_JOIN, async (payload, ack) => {
      const reply = typeof ack === "function" ? ack : () => {};
      try {
        if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
          return reply({ ok: false, error: "Invalid room request." });
        }
        const result = await canJoinRoom(user, payload.room);
        if (!result.ok) return reply({ ok: false, error: result.error });
        socket.join(payload.room);
        return reply({ ok: true, room: payload.room });
      } catch {
        return reply({ ok: false, error: "Could not join room." });
      }
    });

    socket.on(EVENTS.ROOM_LEAVE, (payload, ack) => {
      const reply = typeof ack === "function" ? ack : () => {};
      if (
        !payload ||
        typeof payload.room !== "string" ||
        !(payload.room.startsWith("service:") || payload.room.startsWith("counter:"))
      ) {
        return reply({ ok: false, error: "Only service/counter rooms can be left." });
      }
      socket.leave(payload.room);
      return reply({ ok: true, room: payload.room });
    });

    socket.onAny((event) => {
      if (!KNOWN_CLIENT_EVENTS.has(event)) {
        console.warn(
          `[QueueLess] ignoring unknown socket event "${event}" from user ${user.id}`
        );
      }
    });
  });

  return io;
}

module.exports = { initSocket };
