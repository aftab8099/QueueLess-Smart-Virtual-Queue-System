import { io } from "socket.io-client";

/**
 * Socket.io client singleton (Phase 6).
 * One connection per signed-in session, authenticated by the same
 * HttpOnly cookie as the REST API (withCredentials). The server
 * derives identity/role from the cookie — the client never sends
 * user ids or roles. REST remains the source of truth; socket
 * events are live notifications.
 */

let socket = null;
let intentionalDisconnect = false;

function socketUrl() {
  if (import.meta.env.VITE_SOCKET_URL) return import.meta.env.VITE_SOCKET_URL;
  const apiUrl = import.meta.env.VITE_API_URL || "http://localhost:5000/api";
  try {
    return new URL(apiUrl).origin;
  } catch {
    return "http://localhost:5000";
  }
}

export function connectSocket() {
  if (socket) {
    if (!socket.connected) socket.connect();
    return socket;
  }
  intentionalDisconnect = false;
  socket = io(socketUrl(), {
    withCredentials: true,
    transports: ["websocket", "polling"],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 10000,
    timeout: 10000,
  });
  return socket;
}

export function disconnectSocket() {
  intentionalDisconnect = true;
  if (socket) {
    socket.removeAllListeners();
    socket.disconnect();
    socket = null;
  }
}

export function getSocket() {
  return socket;
}

export function wasIntentionalDisconnect() {
  return intentionalDisconnect;
}
