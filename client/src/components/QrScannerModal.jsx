import { useCallback, useEffect, useRef, useState } from "react";
import {
  BadgeCheck,
  Camera,
  CameraOff,
  ClipboardPaste,
  Loader2,
  ScanLine,
  XCircle,
} from "lucide-react";
import Button from "./Button";
import Modal from "./Modal";
import { Textarea } from "./FormControls";
import { TokenStatusBadge } from "./QueueProgress";
import { normalizeApiError } from "../services/api";
import { verifyQrCode } from "../services/queueService";
import { formatDateTime } from "../utils/formatDate";

const READER_ID = "queueless-qr-reader";

/**
 * Staff QR verification (Phase 8). Camera scanning uses
 * html5-qrcode, lazy-loaded only when staff explicitly start the
 * camera (permission is requested then, never automatically).
 * A manual paste fallback covers no-camera/testing situations.
 * Verification itself is always server-side; scanning never
 * completes or changes the token's queue status.
 */
export default function QrScannerModal({ open, onClose }) {
  const [cameraState, setCameraState] = useState("idle"); // idle|starting|scanning|error
  const [cameraError, setCameraError] = useState("");
  const [manualPayload, setManualPayload] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [result, setResult] = useState(null);
  const [verifyError, setVerifyError] = useState("");
  const scannerRef = useRef(null);
  const verifyingRef = useRef(false);

  const stopCamera = useCallback(async () => {
    const scanner = scannerRef.current;
    scannerRef.current = null;
    if (scanner) {
      try {
        await scanner.stop();
      } catch {
        /* already stopped */
      }
      try {
        scanner.clear();
      } catch {
        /* element may be gone */
      }
    }
    setCameraState("idle");
  }, []);

  const verify = useCallback(
    async (payload) => {
      if (verifyingRef.current || !payload) return;
      verifyingRef.current = true;
      setVerifying(true);
      setResult(null);
      setVerifyError("");
      try {
        const data = await verifyQrCode(payload);
        setResult(data);
        await stopCamera();
      } catch (err) {
        setVerifyError(
          normalizeApiError(err, "QR verification failed. Please try again.").message
        );
      } finally {
        verifyingRef.current = false;
        setVerifying(false);
      }
    },
    [stopCamera]
  );

  const startCamera = useCallback(async () => {
    setCameraError("");
    setResult(null);
    setVerifyError("");
    setCameraState("starting");
    try {
      // Lazy chunk: the scanner library downloads only on demand.
      const { Html5Qrcode } = await import("html5-qrcode");
      const scanner = new Html5Qrcode(READER_ID, { verbose: false });
      scannerRef.current = scanner;
      await scanner.start(
        { facingMode: "environment" },
        { fps: 10, qrbox: { width: 240, height: 240 } },
        (decodedText) => {
          verify(decodedText);
        },
        () => {
          /* per-frame decode misses are normal */
        }
      );
      setCameraState("scanning");
    } catch (err) {
      scannerRef.current = null;
      setCameraState("error");
      const name = err && err.name ? err.name : "";
      setCameraError(
        name === "NotAllowedError" || /permission/i.test(String(err && err.message))
          ? "Camera permission was denied. Allow camera access in your browser, or paste the QR payload below."
          : "Could not start the camera. It needs HTTPS or localhost and a working camera — or paste the QR payload below."
      );
    }
  }, [verify]);

  // Stop the camera whenever the modal closes/unmounts.
  useEffect(() => {
    if (!open) {
      stopCamera();
      setResult(null);
      setVerifyError("");
      setManualPayload("");
      setCameraError("");
    }
  }, [open, stopCamera]);
  useEffect(() => () => {
    const scanner = scannerRef.current;
    if (scanner) scanner.stop().catch(() => {});
  }, []);

  const token = result ? result.token : null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Scan QR Code"
      description="Verify a customer's token QR. Scanning only verifies — it does not complete the token."
      footer={
        <Button variant="secondary" onClick={onClose}>
          Close
        </Button>
      }
    >
      <div className="space-y-4">
        <div
          id={READER_ID}
          className={`overflow-hidden rounded-xl bg-slate-950/5 dark:bg-slate-800/60 ${
            cameraState === "scanning" || cameraState === "starting"
              ? "min-h-[260px]"
              : "hidden"
          }`}
          aria-label="Camera QR scanner viewport"
        />

        {cameraState !== "scanning" ? (
          <Button
            onClick={startCamera}
            disabled={cameraState === "starting" || verifying}
            className="w-full"
          >
            {cameraState === "starting" ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Camera className="h-4 w-4" aria-hidden="true" />
            )}
            {cameraState === "starting" ? "Starting camera…" : "Start camera"}
          </Button>
        ) : (
          <Button variant="secondary" onClick={stopCamera} className="w-full">
            <CameraOff className="h-4 w-4" aria-hidden="true" />
            Stop camera
          </Button>
        )}
        {cameraState === "scanning" && (
          <p className="flex items-center justify-center gap-2 text-sm text-body dark:text-slate-400">
            <ScanLine className="h-4 w-4 animate-pulse text-primary" aria-hidden="true" />
            Point the camera at the customer's QR code…
          </p>
        )}
        {cameraError && (
          <p
            role="alert"
            className="rounded-xl bg-amber-50 px-3.5 py-3 text-sm text-amber-800 ring-1 ring-inset ring-amber-600/20 dark:bg-amber-500/10 dark:text-amber-200"
          >
            {cameraError}
          </p>
        )}

        <div className="flex items-center gap-3" aria-hidden="true">
          <span className="h-px flex-1 bg-line dark:bg-slate-800" />
          <span className="text-xs font-semibold uppercase tracking-wide text-slate-400">
            or paste payload
          </span>
          <span className="h-px flex-1 bg-line dark:bg-slate-800" />
        </div>

        <Textarea
          label="QR payload"
          value={manualPayload}
          onChange={(e) => setManualPayload(e.target.value)}
          placeholder='{"app":"QueueLess","v":1,"tokenId":"…","code":"…"}'
          rows={3}
        />
        <Button
          variant="secondary"
          className="w-full"
          disabled={verifying || !manualPayload.trim()}
          onClick={() => verify(manualPayload.trim())}
        >
          {verifying ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <ClipboardPaste className="h-4 w-4" aria-hidden="true" />
          )}
          {verifying ? "Verifying…" : "Verify pasted QR"}
        </Button>

        {verifyError && (
          <div
            role="alert"
            className="flex items-start gap-3 rounded-xl bg-red-50 px-4 py-3.5 ring-1 ring-inset ring-red-600/20 dark:bg-red-500/10"
          >
            <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-danger" aria-hidden="true" />
            <div>
              <p className="text-sm font-bold text-danger">Verification failed</p>
              <p className="mt-0.5 text-sm text-body dark:text-slate-300">{verifyError}</p>
            </div>
          </div>
        )}

        {result && token && (
          <div
            role="status"
            className="rounded-xl bg-emerald-50 px-4 py-4 ring-1 ring-inset ring-emerald-600/20 dark:bg-emerald-500/10"
          >
            <p className="flex items-center gap-2 text-sm font-bold text-emerald-700 dark:text-emerald-300">
              <BadgeCheck className="h-5 w-5" aria-hidden="true" />
              Token {token.tokenNumber} verified
              {result.alreadyVerified ? " (already verified earlier)" : ""}
            </p>
            <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-body dark:text-slate-400">Customer</dt>
                <dd className="font-semibold text-heading dark:text-white">{token.customerName || "—"}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-body dark:text-slate-400">Status</dt>
                <dd><TokenStatusBadge status={token.status} /></dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-body dark:text-slate-400">Service</dt>
                <dd className="font-semibold text-heading dark:text-white">{token.service ? token.service.name : "—"}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-body dark:text-slate-400">Counter</dt>
                <dd className="font-semibold text-heading dark:text-white">{token.counter ? token.counter.name : "Assigned when called"}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-body dark:text-slate-400">Queue date</dt>
                <dd className="font-semibold text-heading dark:text-white">{token.queueDate}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-body dark:text-slate-400">
                  {token.status === "waiting" ? "Position" : "Joined"}
                </dt>
                <dd className="font-semibold text-heading dark:text-white">
                  {token.status === "waiting"
                    ? `#${token.position} (${token.peopleAhead} ahead)`
                    : formatDateTime(token.joinedAt)}
                </dd>
              </div>
            </dl>
            <p className="mt-3 text-xs text-body dark:text-slate-400">
              Verified {result.verificationCount} time{result.verificationCount === 1 ? "" : "s"}.
              Use Call Next / Complete on the console to move the queue.
            </p>
          </div>
        )}
      </div>
    </Modal>
  );
}
