import { Camera, CameraOff, ClipboardPaste } from "lucide-react";
import type { Html5Qrcode } from "html5-qrcode";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { cn } from "../cn";
import { Button } from "./Button";
import { Input } from "./Input";

export interface QrScannerProps {
  /** Called once per successful scan or paste with the raw text. */
  onResult: (text: string) => void;
  scanLabel?: string;
  pasteLabel?: string;
  pastePlaceholder?: string;
  stopLabel?: string;
  submitLabel?: string;
  cameraErrorLabel?: string;
  cameraHttpsLabel?: string;
  cameraBlockedLabel?: string;
  className?: string;
}

/** Why the camera didn't start, in terms a person can act on. */
export function cameraProblem(failure: unknown, secure = globalThis.isSecureContext !== false) {
  if (!secure) return "https";
  return /NotAllowed|PermissionDenied|Permission denied/i.test(String(failure))
    ? "blocked"
    : "other";
}

/**
 * Camera QR scanner with a paste fallback for devices without camera access. The camera library
 * loads only when the person starts scanning.
 */
export function QrScanner({
  onResult,
  scanLabel = "Scan with camera",
  pasteLabel = "Or paste the code",
  pastePlaceholder = "Paste a pack link or code",
  stopLabel = "Stop camera",
  submitLabel = "Use code",
  cameraErrorLabel = "Camera unavailable. Paste the code below instead.",
  cameraHttpsLabel = "The camera needs a secure (https) address. Paste the code below instead.",
  cameraBlockedLabel = "Camera access is blocked. Allow it in your browser, or paste the code below.",
  className,
}: QrScannerProps) {
  const elementId = `qr-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pasted, setPasted] = useState("");
  const scanner = useRef<Html5Qrcode | null>(null);

  useEffect(
    () => () => {
      scanner.current?.stop().catch(() => undefined);
    },
    [],
  );

  const start = async () => {
    setError(null);
    try {
      const { Html5Qrcode } = await import("html5-qrcode");
      const instance = new Html5Qrcode(elementId);
      scanner.current = instance;
      setScanning(true);
      let handled = false;
      const onScan = (text: string) => {
        if (handled) return;
        handled = true;
        instance.stop().catch(() => undefined);
        setScanning(false);
        onResult(text);
      };
      // The whole frame is read, so a dense receipt code doesn't have to fit inside a box.
      const options = { fps: 10 };
      try {
        await instance.start({ facingMode: "environment" }, options, onScan, undefined);
      } catch (failure) {
        // A counter webcam usually has no rear-facing mode, so fall back to any camera.
        const cameras = await Html5Qrcode.getCameras();
        const camera = cameras.find(({ label }) => /back|rear|environment/i.test(label));
        if (!cameras.length) throw failure;
        await instance.start((camera ?? cameras[0]!).id, options, onScan, undefined);
      }
    } catch (failure) {
      setScanning(false);
      const problem = cameraProblem(failure);
      setError(
        problem === "https"
          ? cameraHttpsLabel
          : problem === "blocked"
            ? cameraBlockedLabel
            : cameraErrorLabel,
      );
    }
  };

  const stop = async () => {
    await scanner.current?.stop().catch(() => undefined);
    setScanning(false);
  };

  const submitPaste = (event: FormEvent) => {
    event.preventDefault();
    const value = pasted.trim();
    if (!value) return;
    onResult(value);
    setPasted("");
  };

  return (
    <div className={cn("grid gap-3", className)}>
      <div
        className={cn(
          "relative overflow-hidden rounded-lg border border-border bg-black",
          scanning ? "block aspect-square max-h-80 w-full sm:aspect-video" : "hidden",
        )}
      >
        <div id={elementId} className="size-full [&_video]:size-full [&_video]:object-cover" />
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        {scanning ? (
          <Button variant="secondary" onClick={stop} leadingIcon={<CameraOff aria-hidden />}>
            {stopLabel}
          </Button>
        ) : (
          <Button variant="secondary" onClick={start} leadingIcon={<Camera aria-hidden />}>
            {scanLabel}
          </Button>
        )}
        <form onSubmit={submitPaste} className="flex min-w-0 flex-1 gap-2">
          <div className="min-w-0 flex-1">
            <Input
              aria-label={pasteLabel}
              placeholder={pastePlaceholder}
              value={pasted}
              onChange={(event) => setPasted(event.target.value)}
              leadingIcon={<ClipboardPaste aria-hidden />}
            />
          </div>
          <Button type="submit" variant="secondary" disabled={!pasted.trim()}>
            {submitLabel}
          </Button>
        </form>
      </div>
      {error && (
        <p className="text-sm text-danger-text" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
