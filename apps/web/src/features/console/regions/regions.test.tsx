/**
 * Tests for the regional heat grid: cells hidden for privacy never show a count, regions with no
 * records are told apart from hidden ones, and the screen explains itself before any release.
 */
import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { careWorkspace, lotFixture, recallFixture, staffUser } from "@/test/care-fixtures";
import { session } from "@/test/fixtures";
import { renderWithApp, stubFetch } from "@/test/render";
import RegionsSection from ".";

const workspace = careWorkspace("regulator", {
  lots: [lotFixture()],
  recalls: [recallFixture()],
  regions: [
    {
      recallId: "recall-1",
      cells: [
        { region: 1, records: 12, suppressed: false },
        { region: 2, records: null, suppressed: true },
        { region: 3, records: null, suppressed: true },
      ],
    },
    {
      recallId: "recall-2",
      cells: [{ region: 1, records: 6, suppressed: false }],
    },
  ],
});

describe("regional heat grid", () => {
  it("labels suppressed cells, never shows a count in them and states the unit", async () => {
    stubFetch({
      "GET /api/session": { body: session(staffUser("regulator")) },
      "GET /api/workspace": { body: workspace },
    });
    renderWithApp(<RegionsSection />);
    const table = await screen.findByRole("table", { name: /Dispense records by recall/ });
    const cells = within(table).getAllByRole("cell");
    const suppressed = cells.filter((cell) => cell.textContent?.includes("suppressed"));
    expect(suppressed).toHaveLength(2);
    for (const cell of suppressed) {
      expect(cell.textContent).toMatch(/<5\s*suppressed/);
      expect(cell.style.backgroundImage).toContain("repeating-linear-gradient");
      expect(cell.style.backgroundColor).toBe("");
    }
    const released = cells.find((cell) => cell.textContent?.includes("12"));
    expect(released?.style.backgroundColor).not.toBe("");
    expect(screen.getByText("Every number is a dispense record")).toBeInTheDocument();
    expect(screen.getAllByText(/<5 suppressed/).length).toBeGreaterThan(0);
    expect(screen.getByText("None recorded")).toBeInTheDocument();
  });

  it("marks a region with no records apart from a suppressed one", async () => {
    stubFetch({
      "GET /api/session": { body: session(staffUser("regulator")) },
      "GET /api/workspace": { body: workspace },
    });
    renderWithApp(<RegionsSection />);
    const table = await screen.findByRole("table", { name: /Dispense records by recall/ });
    const cells = within(table).getAllByRole("cell");
    expect(cells.filter((cell) => cell.textContent?.includes("None"))).toHaveLength(2);
  });

  it("explains itself before any release exists", async () => {
    stubFetch({
      "GET /api/session": { body: session(staffUser("regulator")) },
      "GET /api/workspace": { body: careWorkspace("regulator") },
    });
    renderWithApp(<RegionsSection />);
    expect(await screen.findByText("No regional release yet")).toBeInTheDocument();
  });
});
