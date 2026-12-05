/**
 * Tests for the Documents screen: stored documents are listed with their digest and IPFS CID, and
 * a download is saved only when its bytes match the digest recorded for it.
 */
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { User } from "@/lib/api/types";
import { sha256Hex } from "@/lib/encoding";
import { lotFixture, session, workspaceFor } from "@/test/fixtures";
import { renderWithApp, stubFetch } from "@/test/render";
import DocumentsSection from "./index";

const maker: User = {
  id: "member_2",
  email: "qa@meridian.test",
  name: "Dev Shah",
  role: "manufacturer",
  orgId: "org-manufacturer",
};

const cid = `b${"a".repeat(40)}`;
const bytes = new TextEncoder().encode("certificate bytes");

const routes = (digest: string) => ({
  "GET /api/session": { body: session(maker) },
  "GET /api/workspace": {
    body: { ...workspaceFor(maker), lots: [lotFixture({ documentId: "doc-1" })] },
  },
  [`GET /api/drafts/documents_${maker.id}`]: {
    body: {
      draft: {
        items: [
          {
            id: "doc-1",
            name: "coa.txt",
            digest,
            ownerOrgId: maker.orgId,
            public: true,
            mime: "text/plain",
            storage: "ipfs",
            cid,
            uploadedAt: 1_760_000_000_000,
          },
        ],
      },
    },
  },
});

/** Answers the document download with chosen bytes; everything else goes to the route stub. */
function serveDocument(body: Uint8Array, recorded: string) {
  const stub = globalThis.fetch;
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) =>
    String(input) === "/api/documents/doc-1"
      ? new Response(body.slice().buffer, {
          headers: {
            "X-Content-SHA256": recorded,
            "Content-Disposition": 'attachment; filename="coa.txt"',
          },
        })
      : stub(input, init),
  );
}

describe("Documents", () => {
  it("lists a stored document with its digest and IPFS CID", async () => {
    const digest = await sha256Hex(bytes.buffer as ArrayBuffer);
    stubFetch(routes(digest));
    renderWithApp(<DocumentsSection />, { route: "/console/documents" });
    expect((await screen.findAllByText("coa.txt")).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("button", { name: `Copy ipfs cid ${cid}` }).length).toBeGreaterThan(
      0,
    );
    expect(
      screen.getAllByRole("button", { name: `Copy sha-256 digest ${digest}` }).length,
    ).toBeGreaterThan(0);
  });

  it("saves a file only when its bytes match the recorded digest", async () => {
    const digest = await sha256Hex(bytes.buffer as ArrayBuffer);
    stubFetch(routes(digest));
    serveDocument(bytes, digest);
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    URL.createObjectURL = () => "blob:lotus";
    URL.revokeObjectURL = () => {};
    renderWithApp(<DocumentsSection />, { route: "/console/documents" });
    await userEvent.click(
      (await screen.findAllByRole("button", { name: "Verify & download" }))[0]!,
    );
    expect((await screen.findAllByText("Digest verified")).length).toBeGreaterThan(0);
    expect(click).toHaveBeenCalledOnce();
  });

  it("refuses a file whose bytes differ", async () => {
    const digest = await sha256Hex(bytes.buffer as ArrayBuffer);
    stubFetch(routes(digest));
    serveDocument(new TextEncoder().encode("tampered bytes"), digest);
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    renderWithApp(<DocumentsSection />, { route: "/console/documents" });
    await userEvent.click(
      (await screen.findAllByRole("button", { name: "Verify & download" }))[0]!,
    );
    await waitFor(() => expect(screen.getAllByText("Digest mismatch").length).toBeGreaterThan(0));
    expect(click).not.toHaveBeenCalled();
  });
});
