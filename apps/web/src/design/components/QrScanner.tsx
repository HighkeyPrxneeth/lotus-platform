// A QR code reader that uses the device camera, with a text box to paste the code instead when
// there is no camera or it is blocked.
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
  // Browsers allow the camera only on secure (https or localhost) pages.
  if (!secure) return "https";
  // Browsers word a refused permission differently, so the error text is matched loosely.
  return /NotAllowed|PermissionDenied|Permission denied/i.test(String(failure))
    ? "blocked"
    : "other";
}

/**
 * Starts the camera: the rear-facing one if the device has it, otherwise a camera whose name
 * sounds rear-facing, otherwise the first camera. Throws the first error if there is no camera.
 */
async function startCamera(
  library: typeof Html5Qrcode,
  instance: Html5Qrcode,
  onScan: (text: string) => void,
) {
  // The whole frame is read, so a dense receipt code doesn't have to fit inside a box.
  const options = { fps: 10 };
  try {
    await instance.start({ facingMode: "environment" }, options, onScan, undefined);
  } catch (failure) {
    // A counter webcam usually has no rear-facing mode, so fall back to any camera.
    const cameras = await library.getCameras();
    const camera = cameras.find(({ label }) => /back|rear|environment/i.test(label));
    if (!cameras.length) throw failure;
    await instance.start((camera ?? cameras[0]!).id, options, onScan, undefined);
  }
}

/** The box for typing or pasting a code by hand. Empty or blank text is not submitted. */
function PasteForm({
  onResult,
  pasteLabel,
  pastePlaceholder,
  submitLabel,
}: {
  onResult: (text: string) => void;
  pasteLabel: string;
  pastePlaceholder: string;
  submitLabel: string;
}) {
  const [pasted, setPasted] = useState("");

  const submitPaste = (event: FormEvent) => {
    event.preventDefault();
    const value = pasted.trim();
    if (!value) return;
    onResult(value);
    setPasted("");
  };

  return (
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
  );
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
  // The camera library finds its video box by element id. React's ids contain punctuation, so
  // only the letters and digits are kept.
  const elementId = `qr-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scanner = useRef<Html5Qrcode | null>(null);

  // Turn the camera off when the scanner leaves the page.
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
      // The camera can report the same code several times before it stops; pass on the first only.
      let handled = false;
      const onScan = (text: string) => {
        if (handled) return;
        handled = true;
        instance.stop().catch(() => undefined);
        setScanning(false);
        onResult(text);
      };
      await startCamera(Html5Qrcode, instance, onScan);
    } catch (failure) {
      setScanning(false);
      const problem = cameraProblem(failure);
      if (problem === "https") setError(cameraHttpsLabel);
      else if (problem === "blocked") setError(cameraBlockedLabel);
      else setError(cameraErrorLabel);
    }
  };

  const stop = async () => {
    await scanner.current?.stop().catch(() => undefined);
    setScanning(false);
  };

  return (
    <div className={cn("grid gap-3", className)}>
      {/* The camera picture. The library puts its <video> inside the box with elementId. */}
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
        <PasteForm
          onResult={onResult}
          pasteLabel={pasteLabel}
          pastePlaceholder={pastePlaceholder}
          submitLabel={submitLabel}
        />
      </div>
      {error && (
        <p className="text-sm text-danger-text" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
