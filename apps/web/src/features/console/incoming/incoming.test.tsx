/**
 * Tests for the Incoming stock screen: accepting a shipment shows its effect on stock first,
 * rejecting needs a reason, a recalled lot is flagged as arriving in quarantine, and the empty
 * state explains what to expect.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { Workspace } from "@/lib/api/types";
import {
  lotFixture,
  pharmacist,
  session,
  shipmentFixture,
  stockFixture,
  workspaceFor,
} from "@/test/fixtures";
import { renderWithApp, stubFetch } from "@/test/render";
import IncomingSection from "./index";

const distributor = {
  id: "org-distributor",
  name: "Northline Distribution",
  type: "distributor" as const,
  region: 1,
  facility: "Hub",
  active: true,
};

const workspaceWith = (overrides: Partial<Workspace> = {}): Workspace => {
  const base = workspaceFor(pharmacist);
  return {
    ...base,
    organizations: [...base.organizations, distributor],
    lots: [lotFixture()],
    stocks: [stockFixture({ available: "10", inbound: "10" })],
    shipments: [shipmentFixture()],
    ...overrides,
  };
};

const routes = (workspace: Workspace) => ({
  "GET /api/session": { body: session(pharmacist) },
  "GET /api/workspace": { body: workspace },
  "POST /api/commands": {
    body: {
      status: "committed",
      ledger: "local",
      result: { shipment: shipmentFixture(), requestId: "r", committedAt: 1, events: [] },
    },
  },
});

describe("Incoming stock", () => {
  it("shows what accepting does to stock, then commits", async () => {
    const calls = stubFetch(routes(workspaceWith()));
    renderWithApp(<IncomingSection />, { route: "/console/incoming" });
    await userEvent.click((await screen.findAllByRole("button", { name: "Accept 250 units" }))[0]!);
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Your available stock").parentElement).toHaveTextContent(
      "10260",
    );
    await userEvent.click(within(dialog).getByRole("button", { name: "Accept shipment" }));
    await waitFor(() =>
      expect(calls.find((call) => call.path === "/api/commands")?.body).toMatchObject({
        command: "receive",
        payload: { shipmentId: "shipment-1", action: "accept" },
      }),
    );
  });

  it("requires a reason before rejecting and sends it to the ledger", async () => {
    const calls = stubFetch(routes(workspaceWith()));
    renderWithApp(<IncomingSection />, { route: "/console/incoming" });
    await userEvent.click((await screen.findAllByRole("button", { name: "Reject 250 units" }))[0]!);
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/go back to Northline Distribution/)).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: "Reject shipment" }));
    expect(within(dialog).getByText("Say why, so the sender can act on it.")).toBeInTheDocument();
    expect(calls.some((call) => call.path === "/api/commands")).toBe(false);

    await userEvent.type(within(dialog).getByLabelText(/Reason for rejection/), "Crushed cartons");
    await userEvent.click(within(dialog).getByRole("button", { name: "Reject shipment" }));
    await waitFor(() =>
      expect(calls.find((call) => call.path === "/api/commands")?.body).toMatchObject({
        payload: { shipmentId: "shipment-1", action: "reject", reason: "Crushed cartons" },
      }),
    );
  });

  it("warns that a recalled lot arrives in quarantine", async () => {
    stubFetch(routes(workspaceWith({ lots: [lotFixture({ recallId: "recall-1" })] })));
    renderWithApp(<IncomingSection />, { route: "/console/incoming" });
    expect(await screen.findByText("Recalled or expired stock is on its way")).toBeInTheDocument();
    await userEvent.click(screen.getAllByRole("button", { name: "Accept 250 units" })[0]!);
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/go straight to quarantine/)).toBeInTheDocument();
    expect(within(dialog).getByText("Your quarantine").parentElement).toHaveTextContent("0250");
  });

  it("teaches what to expect when nothing is waiting", async () => {
    stubFetch(routes(workspaceWith({ shipments: [] })));
    renderWithApp(<IncomingSection />, { route: "/console/incoming" });
    expect((await screen.findAllByText("Nothing waiting")).length).toBeGreaterThan(0);
  });
});
