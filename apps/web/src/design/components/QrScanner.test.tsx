// Tests for the QR scanner. The camera library is replaced with a fake, so no real camera is used.
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cameraProblem, QrScanner } from "./QrScanner";

const camera = vi.hoisted(() => ({
  start: vi.fn(),
  stop: vi.fn(async () => undefined),
  getCameras: vi.fn(),
}));

vi.mock("html5-qrcode", () => ({
  Html5Qrcode: class {
    static getCameras = camera.getCameras;
    start = camera.start;
    stop = camera.stop;
  },
}));

const open = async () => userEvent.click(screen.getByRole("button", { name: "Scan with camera" }));

describe("cameraProblem", () => {
  it("tells an insecure page apart from a refused or missing camera", () => {
    expect(cameraProblem(new Error("anything"), false)).toBe("https");
    expect(cameraProblem("NotAllowedError: Permission denied", true)).toBe("blocked");
    expect(cameraProblem(new Error("NotFoundError"), true)).toBe("other");
  });
});

describe("QrScanner", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    camera.start.mockReset();
  });

  it("reads the whole frame of the rear camera", async () => {
    camera.start.mockResolvedValue(undefined);
    render(<QrScanner onResult={() => undefined} />);
    await open();
    await waitFor(() => expect(camera.start).toHaveBeenCalledOnce());
    expect(camera.start.mock.calls[0]!.slice(0, 2)).toEqual([
      { facingMode: "environment" },
      { fps: 10 },
    ]);
  });

  it("falls back to a webcam when there is no rear camera", async () => {
    camera.start.mockRejectedValueOnce(new Error("OverconstrainedError"));
    camera.start.mockResolvedValueOnce(undefined);
    camera.getCameras.mockResolvedValue([{ id: "webcam", label: "Integrated Webcam" }]);
    render(<QrScanner onResult={() => undefined} />);
    await open();
    await waitFor(() => expect(camera.start).toHaveBeenCalledTimes(2));
    expect(camera.start.mock.calls[1]![0]).toBe("webcam");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("explains a refused camera and passes on one scan only", async () => {
    camera.start.mockRejectedValue(new Error("NotAllowedError"));
    camera.getCameras.mockResolvedValue([]);
    const { unmount } = render(<QrScanner onResult={() => undefined} />);
    await open();
    expect(await screen.findByRole("alert")).toHaveTextContent("Camera access is blocked");
    unmount();

    camera.start.mockReset();
    camera.start.mockResolvedValue(undefined);
    const onResult = vi.fn();
    render(<QrScanner onResult={onResult} />);
    await open();
    await waitFor(() => expect(camera.start).toHaveBeenCalledOnce());
    const onScan = camera.start.mock.calls[0]![2] as (text: string) => void;
    onScan("first");
    onScan("second");
    expect(onResult.mock.calls).toEqual([["first"]]);
  });
});
