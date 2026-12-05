/**
 * Tests for registering a lot: inline validation, duplicate detection, storing and checking the
 * certificate before the lot is registered, and keeping the form open when the ledger refuses.
 */
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { User, Workspace } from "@/lib/api/types";
import { sha256Hex } from "@/lib/encoding";
import { lotFixture, session, stockFixture, workspaceFor } from "@/test/fixtures";
import { renderWithApp, stubFetch } from "@/test/render";
import LotsSection from "./index";

const maker: User = {
  id: "member_2",
  email: "qa@meridian.test",
  name: "Dev Shah",
  role: "manufacturer",
  orgId: "org-manufacturer",
};

const base = (overrides: Partial<Workspace> = {}): Workspace => ({
  ...workspaceFor(maker),
  ...overrides,
});

const routes = (workspace: Workspace) => ({
  "GET /api/session": { body: session(maker) },
  "GET /api/workspace": { body: workspace },
  [`GET /api/drafts/documents_${maker.id}`]: { body: { draft: null } },
  [`PUT /api/drafts/documents_${maker.id}`]: { body: { ok: true } },
});

async function openForm() {
  await userEvent.click((await screen.findAllByRole("button", { name: "Register lot" }))[0]!);
  return screen.findByRole("dialog");
}

const submit = () =>
  userEvent.click(
    screen.getAllByRole("button", { name: "Register lot" }).at(-1) as HTMLButtonElement,
  );

describe("Lot registration", () => {
  it("validates inline and sends nothing until the form is complete", async () => {
    const calls = stubFetch(routes(base()));
    renderWithApp(<LotsSection />, { route: "/console/lots" });
    await openForm();
    await submit();
    expect(screen.getByText("Enter the product code.")).toBeInTheDocument();
    expect(screen.getByText("Choose the expiry date.")).toBeInTheDocument();
    expect(screen.getByText("Enter a quantity.")).toBeInTheDocument();
    expect(calls.some((call) => call.path === "/api/commands")).toBe(false);
  });

  it("catches a lot this manufacturer already registered", async () => {
    stubFetch(
      routes(base({ lots: [lotFixture()], stocks: [stockFixture({ orgId: maker.orgId! })] })),
    );
    renderWithApp(<LotsSection />, { route: "/console/lots" });
    await openForm();
    await userEvent.type(screen.getByLabelText(/Product code/), "0093-3109");
    await userEvent.type(screen.getByLabelText(/Lot number/), "AMX-2411");
    await submit();
    expect(screen.getByText("You already registered this product and lot.")).toBeInTheDocument();
  });

  it("stores the certificate, checks its digest, then registers the lot", async () => {
    const bytes = new TextEncoder().encode("Certificate of analysis");
    const digest = await sha256Hex(bytes.buffer as ArrayBuffer);
    const calls = stubFetch({
      ...routes(base()),
      "POST /api/documents": {
        status: 201,
        body: {
          id: "doc-1",
          name: "coa.txt",
          digest,
          ownerOrgId: maker.orgId,
          public: true,
          mime: "text/plain",
        },
      },
      "POST /api/commands": {
        body: {
          status: "committed",
          ledger: "local",
          result: { lot: lotFixture(), requestId: "r", committedAt: 1, events: [] },
        },
      },
    });
    renderWithApp(<LotsSection />, { route: "/console/lots" });
    await openForm();
    await userEvent.type(screen.getByLabelText(/Product code/), "0093-3109");
    await userEvent.type(screen.getByLabelText(/Medicine name/), "Amoxicillin 500 mg");
    await userEvent.type(screen.getByLabelText(/Lot number/), "AMX-2411");
    await userEvent.type(screen.getByLabelText(/Expiry date/), "2099-12-31");
    await userEvent.type(screen.getByLabelText(/Initial base units/), "1200");
    await userEvent.upload(
      screen.getByLabelText(/Certificate of analysis/),
      new File([bytes], "coa.txt", { type: "text/plain" }),
    );
    expect(await screen.findByText("coa.txt")).toBeInTheDocument();
    await submit();

    await waitFor(() => expect(calls.some((call) => call.path === "/api/commands")).toBe(true));
    const paths = calls.map((call) => call.path);
    expect(paths.indexOf("/api/documents")).toBeLessThan(paths.indexOf("/api/commands"));
    expect(calls.find((call) => call.path === "/api/commands")?.body).toMatchObject({
      command: "registerLot",
      payload: {
        namespace: "NDC",
        code: "0093-3109",
        name: "Amoxicillin 500 mg",
        lotNumber: "AMX-2411",
        quantity: "1200",
        documentId: "doc-1",
      },
    });
  });

  it("keeps the form open with the ledger’s message when it refuses", async () => {
    stubFetch({
      ...routes(base()),
      "POST /api/commands": {
        status: 409,
        body: {
          error: {
            code: "LOT_EXISTS",
            message: "This manufacturer already registered that product and lot.",
          },
        },
      },
    });
    renderWithApp(<LotsSection />, { route: "/console/lots" });
    await openForm();
    await userEvent.type(screen.getByLabelText(/Product code/), "0093-3109");
    await userEvent.type(screen.getByLabelText(/Medicine name/), "Amoxicillin 500 mg");
    await userEvent.type(screen.getByLabelText(/Lot number/), "AMX-2411");
    await userEvent.type(screen.getByLabelText(/Expiry date/), "2099-12-31");
    await userEvent.type(screen.getByLabelText(/Initial base units/), "1200");
    await submit();
    expect(
      await screen.findByText("This manufacturer already registered that product and lot."),
    ).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});
