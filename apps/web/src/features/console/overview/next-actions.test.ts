/**
 * Tests for `nextActions`: the suggested next step on the overview for each kind of organization.
 */
import { describe, expect, it } from "vitest";
import type { User } from "@/lib/api/types";
import {
  lotFixture,
  pharmacist,
  shipmentFixture,
  stockFixture,
  workspaceFor,
} from "@/test/fixtures";
import { nextActions } from "./next-actions";

describe("nextActions", () => {
  it("puts recalled stock on the shelf ahead of everything else", () => {
    const actions = nextActions({
      ...workspaceFor(pharmacist),
      lots: [lotFixture({ recallId: "r1" })],
      stocks: [stockFixture()],
      shipments: [shipmentFixture()],
    });
    expect(actions[0]).toMatchObject({ id: "recalled", tone: "danger" });
    expect(actions[0]?.title).toContain("250 recalled units");
    expect(actions.map((action) => action.id)).toContain("incoming");
    expect(actions.map((action) => action.id)).not.toContain("counter");
  });

  it("sends a pharmacy with clean stock to the counter", () => {
    const actions = nextActions({
      ...workspaceFor(pharmacist),
      lots: [lotFixture()],
      stocks: [stockFixture()],
    });
    expect(actions.map((action) => action.id)).toEqual(["counter"]);
  });

  it("asks a new manufacturer to register a lot first", () => {
    const maker: User = { ...pharmacist, role: "manufacturer", orgId: "org-manufacturer" };
    expect(nextActions(workspaceFor(maker)).map((action) => action.id)).toEqual(["register"]);
  });
});
