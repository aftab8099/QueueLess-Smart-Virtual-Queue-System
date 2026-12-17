import { useEffect, useRef } from "react";
import useSocket from "./useSocket";

/**
 * Subscribe to queue socket events for a page (Phase 6).
 * handlers: { "queue:position_updated": (payload) => {}, ... }
 * options.onReconnect: called after a reconnection so the page can
 * refetch authoritative REST state. Listeners are cleaned up on
 * unmount and re-bound if the socket instance changes (re-login).
 * Duplicate deliveries are harmless: handlers should apply the
 * payload and/or refetch REST state, both idempotent.
 */
export default function useQueueRealtime(handlers, options = {}) {
  const { socket, status, reconnectCount } = useSocket();
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;
  const onReconnectRef = useRef(options.onReconnect);
  onReconnectRef.current = options.onReconnect;
  const eventNames = Object.keys(handlers || {}).sort().join(",");

  useEffect(() => {
    if (!socket || !eventNames) return undefined;
    const bound = eventNames.split(",").map((event) => {
      const listener = (payload) => {
        const handler = handlersRef.current && handlersRef.current[event];
        if (handler) handler(payload);
      };
      socket.on(event, listener);
      return [event, listener];
    });
    return () => {
      for (const [event, listener] of bound) socket.off(event, listener);
    };
  }, [socket, eventNames]);

  useEffect(() => {
    if (reconnectCount > 0 && onReconnectRef.current) {
      onReconnectRef.current();
    }
  }, [reconnectCount]);

  return { socket, status, reconnectCount, isLive: status === "connected" };
}
