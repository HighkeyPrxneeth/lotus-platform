import type { Lot, Permit } from "@/lib/api/types";
import { nowSeconds } from "@/lib/format";

export type PermitState = "active" | "exhausted" | "expired";

export function permitState(permit: Permit, now = nowSeconds()): PermitState {
  if (BigInt(permit.balance) === 0n) return "exhausted";
  return permit.expiry <= now ? "expired" : "active";
}

export const permitStateLabels: Record<PermitState, string> = {
  active: "Active",
  exhausted: "Fully dispensed",
  expired: "Expired",
};

export interface Product {
  key: string;
  name: string;
  code: string;
  namespace: string;
  lots: number;
  recalledLots: number;
}

export const productKey = (item: { namespace: string; code: string }) =>
  `${item.namespace} ${item.code}`;

/** Distinct registered products. A permit authorizes a product, never one lot of it. */
export function productsOf(lots: readonly Lot[]): Product[] {
  const products = new Map<string, Product>();
  for (const lot of lots) {
    const key = productKey(lot);
    const product = products.get(key) ?? {
      key,
      name: lot.name,
      code: lot.code,
      namespace: lot.namespace,
      lots: 0,
      recalledLots: 0,
    };
    product.lots++;
    if (lot.recallId) product.recalledLots++;
    products.set(key, product);
  }
  return [...products.values()].sort((a, b) => a.name.localeCompare(b.name));
}
