// Tests for the QR code component and its enlarge button.
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { QRCode } from "./QRCode";

describe("QRCode", () => {
  it("offers no enlarge button unless asked", () => {
    render(<QRCode value="code" label="Receipt" />);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("opens the same code large", async () => {
    render(<QRCode value="code" label="Receipt" enlargeLabel="Enlarge" />);
    await userEvent.click(screen.getByRole("button", { name: "Enlarge" }));
    const dialog = await screen.findByRole("dialog", { name: "Receipt" });
    const large = within(dialog).getByRole("img", { name: "Receipt" });
    expect(large).toHaveAttribute("height", "640");
  });
});
