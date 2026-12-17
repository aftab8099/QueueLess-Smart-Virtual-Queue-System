import { useSocketContext } from "../context/SocketContext";

/** Access the shared socket instance + connection status (Phase 6). */
export default function useSocket() {
  return useSocketContext();
}
