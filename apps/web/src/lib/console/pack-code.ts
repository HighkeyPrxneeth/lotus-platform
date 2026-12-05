// The code printed on a medicine pack: reading it from a scan or paste, and building the link
// printed on the pack.
import type { CodeNamespace } from "@/lib/api/types";

interface PackCode {
  code: string;
  lotNumber: string;
  namespace: CodeNamespace;
}

/** The fields read from a code, before they are checked. */
type PackFields = { code?: unknown; lotNumber?: unknown; namespace?: unknown };

/**
 * The product code systems the app supports: NDC (US National Drug Code), GTIN (the barcode
 * number on retail packs) and LOCAL (an organization's own internal product code).
 */
const NAMESPACES: readonly CodeNamespace[] = ["NDC", "GTIN", "LOCAL"];

/** Thrown for any text that is not a usable pack code. */
export class PackCodeError extends Error {
  constructor() {
    super("This code does not contain a supported medicine product and lot.");
    this.name = "PackCodeError";
  }
}

/** The fields of a JSON pack code, or null when the text is not a JSON object. */
function readJsonFields(value: string): PackFields | null {
  try {
    const parsed = JSON.parse(value) as PackFields;
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

/** The fields of a pack link. Throws PackCodeError when the text cannot be read as an address. */
function readLinkFields(value: string, origin: string): PackFields {
  try {
    // A relative link such as "/verify?code=..." is read against this site's address.
    const url = new URL(value, origin);
    return {
      code: url.searchParams.get("code") ?? url.searchParams.get("ndc"),
      lotNumber: url.searchParams.get("lot"),
      namespace: url.searchParams.get("namespace") ?? "NDC",
    };
  } catch {
    throw new PackCodeError();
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
  const parsed = readJsonFields(value) ?? readLinkFields(value, origin);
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
