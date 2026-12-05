/**
 * Tests for recalls: issuing one (validation, the confirmation step, the exact lot sent, nothing
 * claimed on rejection, the safety-signal option) and the recall detail page's counts.
 */
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { careWorkspace, lotFixture, recallFixture, staffUser } from "@/test/care-fixtures";
import { session } from "@/test/fixtures";
import { renderWithApp, stubFetch } from "@/test/render";
import RecallsSection from ".";

const regulator = staffUser("regulator");

const routes = (extra: Parameters<typeof stubFetch>[0] = {}) => ({
  "GET /api/session": { body: session(regulator) },
  "GET /api/workspace": { body: careWorkspace("regulator", { lots: [lotFixture()] }) },
  "GET /api/imports": { body: { imports: [] } },
  ...extra,
});

async function fillAndReview() {
  await userEvent.click(await screen.findByRole("button", { name: "Issue a recall" }));
  await userEvent.click(screen.getByRole("button", { name: "Review recall" }));
  expect(screen.getByText("Choose the exact lot.")).toBeInTheDocument();
  expect(screen.getByText("Choose Class I, II or III.")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("combobox", { name: /Exact lot/ }));
  await userEvent.click(await screen.findByRole("option", { name: /TB23K118/ }));
  await userEvent.click(screen.getByRole("radio", { name: /^Class I\s?Serious/ }));
  await userEvent.type(screen.getByLabelText(/^Reason/), "Contamination");
  await userEvent.type(screen.getByLabelText(/^Patient instructions/), "Stop taking it");
  await userEvent.click(screen.getByRole("button", { name: "Review recall" }));
  return screen.findByRole("dialog", { name: "Issue this recall?" });
}

describe("issuing a recall", () => {
  it("validates, confirms the immutable decision and sends the exact lot", async () => {
    const recall = recallFixture();
    const calls = stubFetch(
      routes({
        "POST /api/commands": {
          body: {
            status: "committed",
            ledger: "local",
            result: { recall, requestId: "r", committedAt: 1, events: [] },
          },
        },
      }),
    );
    renderWithApp(<RecallsSection />, { route: "/console/recalls" });
    const dialog = await fillAndReview();
    expect(within(dialog).getByText(/can’t be edited or withdrawn/)).toBeInTheDocument();
    expect(calls.some((call) => call.path === "/api/commands")).toBe(false);

    await userEvent.click(within(dialog).getByRole("button", { name: "Issue recall" }));
    expect(await screen.findByText("Recall committed to the ledger")).toBeInTheDocument();
    const sent = calls.find((call) => call.path === "/api/commands")?.body as {
      command: string;
      payload: Record<string, unknown>;
    };
    expect(sent.command).toBe("recall");
    expect(sent.payload).toEqual({
      lotId: "0xlot1",
      classification: 1,
      reason: "Contamination",
      instructions: "Stop taking it",
      fromSignal: false,
    });
  });

  it("claims nothing when the ledger rejects the recall", async () => {
    stubFetch(
      routes({
        "POST /api/commands": {
          status: 409,
          body: { error: { code: "ALREADY_RECALLED", message: "A recall already exists." } },
        },
      }),
    );
    renderWithApp(<RecallsSection />, { route: "/console/recalls" });
    const dialog = await fillAndReview();
    await userEvent.click(within(dialog).getByRole("button", { name: "Issue recall" }));
    expect(await within(dialog).findByText("A recall already exists.")).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Issue this recall?" })).toBeInTheDocument();
    expect(screen.queryByText("Dispensing blocked")).not.toBeInTheDocument();
  });

  it("offers the safety-signal basis only for a lot past the threshold", async () => {
    stubFetch(routes());
    renderWithApp(<RecallsSection />, { route: "/console/recalls" });
    await userEvent.click(await screen.findByRole("button", { name: "Issue a recall" }));
    await userEvent.click(screen.getByRole("combobox", { name: /Exact lot/ }));
    await userEvent.click(await screen.findByRole("option", { name: /TB23K118/ }));
    await userEvent.click(screen.getByRole("combobox", { name: /Basis/ }));
    expect(await screen.findByRole("option", { name: "Patient safety signal" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });
});

describe("recall detail", () => {
  const workspace = careWorkspace("regulator", {
    lots: [lotFixture({ recallId: "recall-1", reportCount: 2, severitySum: 7 })],
    recalls: [recallFixture()],
    organizations: [],
  });

  it("separates units from records and shows counts without a response rate", async () => {
    stubFetch(routes({ "GET /api/workspace": { body: workspace } }));
    const { container } = renderWithApp(<RecallsSection />, {
      route: "/console/recalls?id=recall-1",
    });
    expect(await screen.findByText("Units dispensed")).toBeInTheDocument();
    expect(screen.getByText("Dispense records")).toBeInTheDocument();
    expect(screen.getByText("3 anonymous proofs received")).toBeInTheDocument();
    expect(within(screen.getByText("Stopped using it").closest("li")!).getByText("2")).toBeTruthy();
    expect(screen.getByText("Manual action")).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/\d\s*%/);
  });

  it("marks a recall from a safety signal", async () => {
    stubFetch(
      routes({
        "GET /api/workspace": {
          body: { ...workspace, recalls: [recallFixture({ fromSignal: true })] },
        },
      }),
    );
    renderWithApp(<RecallsSection />, { route: "/console/recalls?id=recall-1" });
    expect(await screen.findByText("Patient safety signal")).toBeInTheDocument();
  });
});
