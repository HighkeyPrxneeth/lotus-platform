// Tests for the top-bar ledger status button and the activity drawer it opens.
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { renderWithApp, stubFetch } from "@/test/render";
import { LedgerIndicator } from "./LedgerIndicator";

describe("LedgerIndicator", () => {
  it("shows mode and height and lists committed activity in the drawer", async () => {
    stubFetch({
      "GET /api/ledger/status": {
        body: {
          mode: "fabric",
          network: "lotus-fabric",
          channel: "lotus",
          height: 1284,
          peers: [
            { name: "peer0.org1", org: "Org1MSP", status: "up" },
            { name: "peer0.org2", org: "Org2MSP", status: "down" },
          ],
          checkedAt: Date.now(),
        },
      },
      "GET /api/ledger/activity": {
        body: {
          items: [
            {
              txId: "0xabc123def4567890",
              block: 1284,
              command: "registerLot",
              actorRole: "manufacturer",
              orgName: "Meridian Pharma",
              at: Date.now(),
              status: "committed",
            },
          ],
        },
      },
    });
    renderWithApp(<LedgerIndicator />);
    const trigger = await screen.findByRole("button", { name: /Fabric ledger, block 1284/ });
    await userEvent.click(trigger);
    expect(await screen.findByText("Lot registered")).toBeInTheDocument();
    expect(screen.getByText("Meridian Pharma")).toBeInTheDocument();
    expect(screen.getByText("1 of 2 up")).toBeInTheDocument();
  });
});
