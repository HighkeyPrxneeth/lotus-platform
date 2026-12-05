/** Tests for `documentRows`: which lot certificates each role sees on the Documents screen. */
import { describe, expect, it } from "vitest";
import type { Lot, Stock, Workspace } from "@/lib/api/types";
import { documentRows } from "./rows";

const lot = (id: string, manufacturerId: string) =>
  ({ id, manufacturerId, name: id, lotNumber: id, documentId: `doc-${id}` }) as Lot;

const workspace = (orgId: string, role: string, stocks: Partial<Stock>[]) =>
  ({
    lots: [lot("a", "maker"), lot("b", "maker"), lot("c", "other")],
    stocks,
    shipments: [],
    recalls: [],
    documents: [],
    user: { orgId, role },
  }) as unknown as Workspace;

const ids = (value: Workspace) => documentRows(value, []).map((row) => row.id);

describe("documentRows", () => {
  it("lists a manufacturer's own lot certificates only", () => {
    expect(ids(workspace("maker", "manufacturer", []))).toEqual(["doc-a", "doc-b"]);
  });

  it("lists certificates for the lots a pharmacy holds", () => {
    expect(ids(workspace("shop", "pharmacy", [{ orgId: "shop", lotId: "c" }]))).toEqual(["doc-c"]);
  });

  it("names a document a colleague stored, from the ledger's record", () => {
    const stored = { id: "doc-a", name: "Assay.pdf", digest: "ab", ownerOrgId: "maker" };
    const value = { ...workspace("maker", "manufacturer", []), documents: [stored] };
    expect(documentRows(value as unknown as Workspace, [])[0]).toMatchObject({
      title: "Assay.pdf",
      record: stored,
    });
  });

  it("lists every certificate for oversight roles", () => {
    expect(ids(workspace("agency", "regulator", []))).toHaveLength(3);
  });
});
