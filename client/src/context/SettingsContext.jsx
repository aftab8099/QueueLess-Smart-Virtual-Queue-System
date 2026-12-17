import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { fetchPublicSettings } from "../services/settingsService";

const SettingsContext = createContext(null);

const FALLBACK = {
  appName: "QueueLess",
  queueJoiningEnabled: true,
  maintenanceMode: false,
};

/**
 * Public system settings (Phase 7): app name + joining/maintenance
 * flags, fetched on load and refreshed when a settings:updated
 * socket event arrives (handled in SocketContext via refresh) or
 * when a page explicitly reloads. Falls back to QueueLess defaults
 * if the API is unreachable so the shell always renders.
 */
export function SettingsProvider({ children }) {
  const [settings, setSettings] = useState(FALLBACK);

  const refreshSettings = useCallback(async () => {
    try {
      const data = await fetchPublicSettings();
      setSettings({ ...FALLBACK, ...data });
      return data;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    refreshSettings();
  }, [refreshSettings]);

  const value = useMemo(
    () => ({ settings, appName: settings.appName || "QueueLess", refreshSettings, setSettings }),
    [settings, refreshSettings]
  );

  return (
    <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>
  );
}

export function useSettings() {
  const context = useContext(SettingsContext);
  if (!context) {
    return { settings: FALLBACK, appName: "QueueLess", refreshSettings: async () => null, setSettings: () => {} };
  }
  return context;
}
