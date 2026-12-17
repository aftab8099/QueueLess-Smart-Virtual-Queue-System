import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useAuth } from "./AuthContext";
import { useToast } from "./ToastContext";
import { useSettings } from "./SettingsContext";
import { playCalledSound } from "../components/NotificationToast";
import {
  connectSocket,
  disconnectSocket,
  wasIntentionalDisconnect,
} from "../services/socket";

const SocketContext = createContext(null);

/**
 * Socket lifecycle + global live notifications (Phase 6).
 * Connects when a user is signed in, disconnects on logout/session
 * expiry, surfaces connection lost/reconnected toasts once per
 * transition, and turns important own-token events into toasts.
 * Position toasts are deliberately rare (only when your turn is
 * nearly here) to avoid spam — the token card itself updates live.
 */
export function SocketProvider({ children }) {
  const { user } = useAuth();
  const { toastSuccess, toastError, toastInfo } = useToast();
  const { setSettings } = useSettings();
  const [socket, setSocket] = useState(null);
  const [status, setStatus] = useState("offline"); // connected | reconnecting | offline
  const [reconnectCount, setReconnectCount] = useState(0);
  const toastRef = useRef({ toastSuccess, toastError, toastInfo });
  toastRef.current = { toastSuccess, toastError, toastInfo };
  const peopleAheadRef = useRef(new Map());

  useEffect(() => {
    if (!user) {
      disconnectSocket();
      setSocket(null);
      setStatus("offline");
      return undefined;
    }

    const instance = connectSocket();
    setSocket(instance);
    setStatus(instance.connected ? "connected" : "reconnecting");
    let hasConnected = instance.connected;
    let lostToastShown = false;

    const onConnect = () => {
      setStatus("connected");
      if (hasConnected) {
        // Reconnection: pages refetch REST state via reconnectCount.
        setReconnectCount((count) => count + 1);
        toastRef.current.toastSuccess(
          "Reconnected. Your queue information is up to date."
        );
      }
      hasConnected = true;
      lostToastShown = false;
    };
    const onDisconnect = () => {
      if (wasIntentionalDisconnect()) return;
      setStatus("reconnecting");
      if (!lostToastShown) {
        lostToastShown = true;
        toastRef.current.toastError(
          "Live connection lost. Reconnecting… your place in the queue is safe."
        );
      }
    };
    const onConnectError = () => {
      if (!wasIntentionalDisconnect()) setStatus("reconnecting");
    };

    const onTokenCalled = (payload) => {
      const token = payload && payload.token;
      if (!token) return;
      playCalledSound();
      toastRef.current.toastSuccess(
        `Your token ${token.tokenNumber} has been called${
          token.counter ? ` at ${token.counter.name}` : ""
        }. Please proceed to the counter.`
      );
    };
    const onTokenCompleted = (payload) => {
      const token = payload && payload.token;
      if (!token) return;
      toastRef.current.toastSuccess(
        `Token ${token.tokenNumber} completed. Thank you for using QueueLess.`
      );
    };
    const onTokenSkipped = (payload) => {
      const token = payload && payload.token;
      if (!token) return;
      toastRef.current.toastInfo(
        `Token ${token.tokenNumber} was skipped. Please join the queue again if you still need service.`
      );
    };
    const onPositionUpdated = (payload) => {
      const token = payload && payload.token;
      if (!token || token.peopleAhead === null || token.peopleAhead === undefined) return;
      const previous = peopleAheadRef.current.get(token.id);
      peopleAheadRef.current.set(token.id, token.peopleAhead);
      if (
        previous !== undefined &&
        token.peopleAhead < previous &&
        token.peopleAhead <= 1
      ) {
        toastRef.current.toastInfo(
          token.peopleAhead === 0
            ? `You are next in line (${token.tokenNumber}). Please stay nearby.`
            : `Almost your turn — 1 person ahead of ${token.tokenNumber}.`
        );
      }
    };

    // Phase 7: system settings + staff assignment live updates.
    // Toasts respect notificationPreferences when the payload
    // carries them (admin/staff); dashboards always refetch data.
    const onSettingsUpdated = (payload) => {
      const next = payload && payload.settings;
      if (!next) return;
      setSettings((prev) => ({ ...prev, ...next }));
      const prefs = next.notificationPreferences;
      const toastAllowed =
        user.role === "admin"
          ? !prefs || prefs.adminToasts !== false
          : user.role === "staff"
            ? !prefs || prefs.staffToasts !== false
            : false;
      if (toastAllowed) {
        toastRef.current.toastInfo(
          next.maintenanceMode
            ? "Maintenance mode is on. New queue joining is paused."
            : next.queueJoiningEnabled === false
              ? "Queue joining has been paused by the administrator."
              : "System settings updated."
        );
      }
    };
    const onAssignmentChanged = (payload) => {
      if (!payload || payload.staffId !== user.id) return;
      if (user.role === "staff") {
        toastRef.current.toastInfo(
          payload.counter
            ? `You have been assigned to ${payload.counter.name}.`
            : "Your counter assignment has been removed. Please contact your administrator."
        );
      }
    };
    instance.on("settings:updated", onSettingsUpdated);
    instance.on("staff:assignment_changed", onAssignmentChanged);

    instance.on("connect", onConnect);
    instance.on("disconnect", onDisconnect);
    instance.on("connect_error", onConnectError);
    if (user.role === "user") {
      instance.on("queue:token_called", onTokenCalled);
      instance.on("queue:token_completed", onTokenCompleted);
      instance.on("queue:token_skipped", onTokenSkipped);
      instance.on("queue:position_updated", onPositionUpdated);
    }

    return () => {
      instance.off("settings:updated", onSettingsUpdated);
      instance.off("staff:assignment_changed", onAssignmentChanged);
      instance.off("connect", onConnect);
      instance.off("disconnect", onDisconnect);
      instance.off("connect_error", onConnectError);
      instance.off("queue:token_called", onTokenCalled);
      instance.off("queue:token_completed", onTokenCompleted);
      instance.off("queue:token_skipped", onTokenSkipped);
      instance.off("queue:position_updated", onPositionUpdated);
    };
  }, [user]);

  const value = useMemo(
    () => ({ socket, status, reconnectCount }),
    [socket, status, reconnectCount]
  );

  return <SocketContext.Provider value={value}>{children}</SocketContext.Provider>;
}

export function useSocketContext() {
  const context = useContext(SocketContext);
  if (!context) throw new Error("useSocket must be used within SocketProvider");
  return context;
}
