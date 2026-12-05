/** Tests for issuing a permit: the one-time handover appears only after the ledger commits. */
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { keccak256 } from "ethers";
import { describe, expect, it } from "vitest";
import type { Permit } from "@/lib/api/types";
import { careWorkspace, lotFixture, staffUser } from "@/test/care-fixtures";
import { session } from "@/test/fixtures";
import { renderWithApp, stubFetch } from "@/test/render";
import { parsePermitCredential } from "@/lib/console/permit-credential";
import PrescribeSection from ".";

describe("issuing a permit", () => {
  it("shows the one-time handover only after the ledger commits", async () => {
    let sent: Record<string, string | number> = {};
    const calls = stubFetch({
      "GET /api/session": { body: session(staffUser("prescriber")) },
      "GET /api/workspace": { body: careWorkspace("prescriber", { lots: [lotFixture()] }) },
    });
    const stubbed = globalThis.fetch;
    globalThis.fetch = async (input, init) => {
      if (String(input) !== "/api/commands") return stubbed(input, init);
      sent = JSON.parse(String(init?.body)).payload;
      const permit: Permit = {
        id: "permit-1",
        code: String(sent.code),
        namespace: "NDC",
        balance: "30",
        quantity: "30",
        expiry: Number(sent.expiry),
        prescriberId: "org-prescriber",
        holderCommit: String(sent.holderCommit),
        boundOrgId: null,
        createdAt: 1,
      };
      return new Response(
        JSON.stringify({
          status: "committed",
          ledger: "local",
          result: { permit, requestId: "r", committedAt: 1, events: [] },
        }),
      );
    };
    renderWithApp(<PrescribeSection />);
    await userEvent.click(await screen.findByRole("combobox", { name: /Product/ }));
    await userEvent.click(await screen.findByRole("option", { name: /Metrolene/ }));
    await userEvent.type(screen.getByLabelText(/^Quantity/), "0");
    await userEvent.click(screen.getByRole("button", { name: "Sign and issue permit" }));
    expect(screen.getByText("Enter a positive whole number of base units.")).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: /QR/ })).not.toBeInTheDocument();

    await userEvent.clear(screen.getByLabelText(/^Quantity/));
    await userEvent.type(screen.getByLabelText(/^Quantity/), "30");
    await userEvent.click(screen.getByRole("button", { name: "Sign and issue permit" }));

    expect(
      await screen.findByText("The permit secret is shown only this once"),
    ).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /QR/ })).toBeInTheDocument();
    const link = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Patient import link" });
    const credential = parsePermitCredential(link.value);
    expect(credential?.id).toBe("permit-1");
    expect(keccak256(credential!.permitSecret)).toBe(sent.holderCommit);
    expect(screen.getByRole("button", { name: "Sign and issue permit" })).toBeDisabled();
    expect(sent).not.toHaveProperty("permitSecret");
    expect(calls.some((call) => JSON.stringify(call.body ?? "").includes("permitSecret"))).toBe(
      false,
    );
  });
});
