// Tests for the pharmacy's dispensing counter: handover is released only after the ledger
// commits, recalled or expired lots and codes from another network are blocked, and a failed batch
// names the failing item and keeps the queue.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import type { SignedReceipt, Workspace } from "@/lib/api/types";
import { lotFixture, pharmacist, session, stockFixture, workspaceFor } from "@/test/fixtures";
import { renderWithApp, stubFetch } from "@/test/render";
import CounterSection from "./index";
import type { QueuedFill } from "./review";

const permitSecret = `0x${"cd".repeat(32)}`;
const patientCode = JSON.stringify({
  v: 2,
  permitId: "permit-1",
  permitSecret,
  commitment: "987654321",
  index: 0,
  network: "lotus-local-v2",
});
const packCode = JSON.stringify({ code: "0093-3109", lotNumber: "AMX-2411", namespace: "NDC" });

const receipt: SignedReceipt = {
  v: 2,
  type: "receipt",
  network: "lotus-local-v2",
  signature: "c2lnbmF0dXJl",
  id: "receipt-1",
  lotId: "0xlot1",
  orgId: "org-pharmacy",
  pharmacy: "Northside Pharmacy",
  region: 1,
  quantity: "30",
  commitment: "987654321",
  at: 1_760_000_000,
};

const stocked = (overrides: Partial<Workspace> = {}): Workspace => ({
  ...workspaceFor(pharmacist),
  lots: [lotFixture()],
  stocks: [stockFixture()],
  ...overrides,
});

function routes(workspace: Workspace, queue: QueuedFill[] = []) {
  return {
    "GET /api/session": { body: session(pharmacist) },
    "GET /api/workspace": { body: workspace },
    [`GET /api/drafts/fills_${pharmacist.id}`]: { body: { draft: { items: queue } } },
    [`PUT /api/drafts/fills_${pharmacist.id}`]: { body: { ok: true } },
  };
}

const committed = {
  status: 200,
  body: {
    status: "committed",
    ledger: "local",
    result: { receipt, requestId: "r", committedAt: 1, events: [] },
  },
};

async function paste(label: string, value: string) {
  const input = await screen.findByLabelText(label);
  await userEvent.click(input);
  await userEvent.paste(value);
  await userEvent.click(
    within(input.closest("form") as HTMLElement).getByRole("button", { name: "Use code" }),
  );
}

const handover = (state: string) => document.querySelector(`[data-handover="${state}"]`);

describe("Dispensing counter", () => {
  beforeEach(() => sessionStorage.clear());

  it("releases handover only after the ledger commits, then shows the receipt", async () => {
    let release = (_value: Response) => {};
    const calls = stubFetch(routes(stocked()));
    const base = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith("/api/commands")) {
        await base(input, init).catch(() => undefined);
        return new Promise<Response>((done) => {
          release = done;
        });
      }
      return base(input, init);
    }) as typeof fetch;

    renderWithApp(<CounterSection />, { route: "/console/counter" });
    await paste("Paste the patient code", patientCode);
    await paste("Paste the pack code", packCode);

    await screen.findByLabelText(/Quantity in base units/);
    expect(document.querySelector('[data-check="recall"][data-state="pass"]')).not.toBeNull();
    expect(document.querySelector('[data-check="balance"][data-state="ledger"]')).not.toBeNull();
    expect(handover("locked")).not.toBeNull();

    await userEvent.type(screen.getByLabelText(/Quantity in base units/), "30");
    await userEvent.click(screen.getByRole("button", { name: "Dispense" }));

    await waitFor(() => expect(handover("committing")).not.toBeNull());
    expect(screen.queryByRole("img", { name: "Signed dispense receipt" })).toBeNull();

    release(new Response(JSON.stringify(committed.body), { status: 200 }));
    await waitFor(() => expect(handover("released")).not.toBeNull());
    expect(screen.getByRole("img", { name: "Signed dispense receipt" })).toBeInTheDocument();
    expect(document.body.textContent).not.toContain(permitSecret);

    const sent = calls.find((call) => call.path === "/api/commands");
    expect(sent?.body).toMatchObject({
      command: "dispense",
      payload: {
        lotId: "0xlot1",
        permitId: "permit-1",
        permitSecret,
        commitment: "987654321",
        quantity: "30",
      },
    });
  });

  it("blocks a recalled lot and offers no way to dispense it", async () => {
    const calls = stubFetch({
      ...routes(
        stocked({
          lots: [lotFixture({ recallId: "recall-1" })],
          recalls: [
            {
              id: "recall-1",
              lotId: "0xlot1",
              classification: 1,
              reason: "Contaminated batch.",
              instructions: "Stop.",
              fromSignal: false,
              documentId: null,
              regulatorId: "org-authority",
              issuedAt: 1,
              cutoffRecords: 0,
              acks: 0,
              actions: { 1: 0, 2: 0, 3: 0 },
            },
          ],
        }),
      ),
    });
    renderWithApp(<CounterSection />, { route: "/console/counter" });
    await paste("Paste the patient code", patientCode);
    await paste("Paste the pack code", packCode);

    expect((await screen.findAllByText("Recalled lot. Do not dispense.")).length).toBeGreaterThan(
      0,
    );
    expect(screen.getByText(/Contaminated batch/)).toBeInTheDocument();
    expect(handover("blocked")).not.toBeNull();
    expect(document.querySelector('[data-check="recall"][data-state="fail"]')).not.toBeNull();
    expect(screen.queryByRole("button", { name: "Dispense" })).toBeNull();
    expect(calls.some((call) => call.path === "/api/commands")).toBe(false);
  });

  it("blocks an expired lot", async () => {
    stubFetch(
      routes(stocked({ lots: [lotFixture({ expiry: Math.floor(Date.now() / 1000) - 60 })] })),
    );
    renderWithApp(<CounterSection />, { route: "/console/counter" });
    await paste("Paste the patient code", patientCode);
    await paste("Paste the pack code", packCode);
    expect((await screen.findAllByText("Expired lot. Do not dispense.")).length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "Dispense" })).toBeNull();
  });

  it("refuses a code from another network", async () => {
    stubFetch(routes(stocked()));
    renderWithApp(<CounterSection />, { route: "/console/counter" });
    await paste(
      "Paste the patient code",
      JSON.stringify({ ...JSON.parse(patientCode), network: "elsewhere" }),
    );
    expect(await screen.findByText(/different LOTUS network/)).toBeInTheDocument();
    expect(handover("locked")).not.toBeNull();
  });

  it("names the failing item when a batch fails, and keeps the queue", async () => {
    const fill = (key: string, commitment: string, quantity: string): QueuedFill => ({
      key,
      lotId: "0xlot1",
      permitId: `permit-${key}`,
      permitSecret,
      commitment,
      quantity,
    });
    const calls = stubFetch({
      ...routes(stocked(), [fill("a", "111", "10"), fill("b", "222", "90")]),
      "POST /api/commands": {
        status: 400,
        body: {
          error: {
            code: "PERMIT_EXHAUSTED",
            message: "Item 2: Quantity exceeds the prescription balance.",
          },
        },
      },
    });
    renderWithApp(<CounterSection />, { route: "/console/counter" });
    await userEvent.click(await screen.findByRole("tab", { name: /Batch/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Submit 2 as one batch" }));

    expect(await screen.findByText("Item 2 stopped the batch")).toBeInTheDocument();
    expect(screen.getByText(/Quantity exceeds the prescription balance/)).toBeInTheDocument();
    expect(screen.getByText(/Nothing was recorded/)).toBeInTheDocument();
    const failed = document.querySelectorAll("[data-failed]");
    expect(failed).toHaveLength(1);
    expect(within(failed[0] as HTMLElement).getByText("2")).toBeInTheDocument();

    const sent = calls.find((call) => call.path === "/api/commands")?.body as {
      payload: { items: Record<string, unknown>[] };
    };
    expect(sent.payload.items).toHaveLength(2);
    expect(sent.payload.items[0]).not.toHaveProperty("key");
    expect(screen.getAllByRole("listitem").length).toBeGreaterThanOrEqual(2);
    expect(calls.filter((call) => call.method === "PUT")).toHaveLength(0);
  });
});

describe("counter page description", () => {
  it("names the steps in the order the screen asks for them: patient code, then pack", async () => {
    const { sections } = await import("@/app/console/sections");
    const description = sections.find((section) => section.id === "counter")!.description;
    expect(description.indexOf("patient’s code")).toBeGreaterThanOrEqual(0);
    expect(description.indexOf("patient’s code")).toBeLessThan(description.indexOf("pack"));
  });
});
