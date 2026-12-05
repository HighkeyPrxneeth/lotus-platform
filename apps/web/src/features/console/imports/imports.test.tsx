/**
 * Tests for importing recall notices from outside sources: an ambiguous notice stays unresolved,
 * a draft recall is offered only for an exact match (and nothing is issued automatically), and
 * text that isn't a list of notices is rejected before any API call.
 */
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { ImportItem } from "@/lib/api/types";
import { careWorkspace, lotFixture, staffUser } from "@/test/care-fixtures";
import { session } from "@/test/fixtures";
import { renderWithApp, stubFetch } from "@/test/render";
import ImportsSection from ".";

const unresolved: ImportItem = {
  source: {
    recall_number: "D-0001",
    classification: "Class II",
    product_description: "Metrolene tablets",
    reason_for_recall: "Failed dissolution",
    product_ndc: ["0002-1433-80"],
    code_info: "Lot Number: ZZ999",
  },
  sourceDigest: "a".repeat(64),
  lotIds: [],
  status: "unresolved",
};

const exact: ImportItem = {
  source: {
    recall_number: "D-0002",
    classification: "Class I",
    product_ndc: ["0002-1433-80"],
    code_info: "Lot Number: TB23K118",
  },
  sourceDigest: "b".repeat(64),
  lotIds: ["0xlot1"],
  status: "exact-candidates",
};

const routes = (items: ImportItem[]) => ({
  "GET /api/session": { body: session(staffUser("regulator")) },
  "GET /api/workspace": { body: careWorkspace("regulator", { lots: [lotFixture()] }) },
  "GET /api/imports": { body: { imports: [{ id: "batch", items }] } },
});

const openNotice = async (number: string) =>
  userEvent.click((await screen.findAllByText(number))[0]!);

describe("recall sources", () => {
  it("keeps an ambiguous notice unresolved, says why and offers no recall", async () => {
    stubFetch(routes([unresolved]));
    renderWithApp(<ImportsSection />);
    expect((await screen.findAllByText("Unresolved")).length).toBeGreaterThan(0);
    await openNotice("D-0001");
    const sheet = await screen.findByRole("dialog");
    expect(within(sheet).getByText("Unresolved")).toBeInTheDocument();
    expect(within(sheet).getByText(/none of its lots match ZZ999/)).toBeInTheDocument();
    expect(within(sheet).getByText(/Nothing was mapped automatically/)).toBeInTheDocument();
    expect(within(sheet).queryByRole("link", { name: "Draft a recall" })).toBeNull();
  });

  it("offers a draft recall only from an exact candidate, and issues nothing itself", async () => {
    const calls = stubFetch(routes([exact]));
    renderWithApp(<ImportsSection />);
    await openNotice("D-0002");
    const link = await within(await screen.findByRole("dialog")).findByRole("link", {
      name: "Draft a recall",
    });
    expect(link.getAttribute("href")).toContain(`notice=${"b".repeat(64)}`);
    expect(link.getAttribute("href")).toContain("lot=0xlot1");
    expect(calls.some((call) => call.method === "POST")).toBe(false);
  });

  it("rejects text that isn't a list of notices before calling the API", async () => {
    const calls = stubFetch(routes([]));
    renderWithApp(<ImportsSection />);
    await userEvent.click(await screen.findByRole("button", { name: "Import JSON" }));
    await userEvent.type(screen.getByLabelText(/Source records/), "not json");
    await userEvent.click(screen.getByRole("button", { name: "Import and match lots" }));
    expect(await screen.findByText(/isn’t valid JSON/)).toBeInTheDocument();
    expect(calls.some((call) => call.path === "/api/imports" && call.method === "POST")).toBe(
      false,
    );
  });
});
