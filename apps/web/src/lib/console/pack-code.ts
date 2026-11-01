import type { CodeNamespace } from "@/lib/api/types";

export interface PackCode {
  code: string;
  lotNumber: string;
  namespace: CodeNamespace;
}

const NAMESPACES: readonly CodeNamespace[] = ["NDC", "GTIN", "LOCAL"];

export class PackCodeError extends Error {
  constructor() {
    super("This code does not contain a supported medicine product and lot.");
    this.name = "PackCodeError";
  }
}

/**
 * Reads a medicine pack code: either JSON `{ code, lotNumber, namespace? }` or a link with
 * `?code=` (or `?ndc=`), `&lot=` and optional `&namespace=`.
 */
export function parsePackCode(
  value: string,
  origin = globalThis.location?.origin ?? "http://localhost",
): PackCode {
  let parsed: { code?: unknown; lotNumber?: unknown; namespace?: unknown };
  try {
    parsed = JSON.parse(value) as typeof parsed;
    if (!parsed || typeof parsed !== "object") throw new PackCodeError();
  } catch {
    try {
      const url = new URL(value, origin);
      parsed = {
        code: url.searchParams.get("code") ?? url.searchParams.get("ndc"),
        lotNumber: url.searchParams.get("lot"),
        namespace: url.searchParams.get("namespace") ?? "NDC",
      };
    } catch {
      throw new PackCodeError();
    }
  }
  const namespace = (parsed.namespace ?? "NDC") as CodeNamespace;
  if (
    typeof parsed.code !== "string" ||
    !parsed.code ||
    typeof parsed.lotNumber !== "string" ||
    !parsed.lotNumber ||
    !NAMESPACES.includes(namespace)
  )
    throw new PackCodeError();
  return { code: parsed.code, lotNumber: parsed.lotNumber, namespace };
}

/** The link printed on packs: opens /verify pre-filled. */
export function packLink(pack: PackCode, origin = globalThis.location?.origin ?? ""): string {
  const query = new URLSearchParams({
    code: pack.code,
    lot: pack.lotNumber,
    namespace: pack.namespace,
  });
  return `${origin}/verify?${query}`;
}
