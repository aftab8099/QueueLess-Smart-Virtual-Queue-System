import { useCallback, useEffect, useState } from "react";
import { fetchHealthStatus } from "../services/healthService";

/**
 * Hook that checks backend health on mount and exposes a retry.
 * State shape: { status: "loading" | "connected" | "error", data, error }
 */
export function useHealthCheck() {
  const [state, setState] = useState({
    status: "loading",
    data: null,
    error: null,
  });

  const checkHealth = useCallback(async () => {
    setState({ status: "loading", data: null, error: null });
    try {
      const data = await fetchHealthStatus();
      setState({ status: "connected", data, error: null });
    } catch (error) {
      setState({
        status: "error",
        data: null,
        error:
          "Unable to reach the QueueLess API. Please make sure the backend server is running.",
      });
    }
  }, []);

  useEffect(() => {
    checkHealth();
  }, [checkHealth]);

  return { ...state, retry: checkHealth };
}
