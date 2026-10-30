/** Small deterministic helpers shared by the attack simulations. */
import { createHash } from "node:crypto";
import { FIELD } from "@lotus/domain/crypto";

export type Random = () => number;

/**
 * A reproducible patient secret: SHA-256 of a label reduced into the BN254 field. Uniform enough
 * for statistics, and it makes every run of a simulation see the same commitments.
 */
export const seededSecret = (label: string): bigint =>
  BigInt(`0x${createHash("sha256").update(label).digest("hex")}`) % FIELD;

/** Linear congruential generator: fast, seedable and identical on every platform. */
export function prng(seed: number): Random {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

/** Knuth's Poisson sampler; accurate enough for the small per-minute rates used here. */
export function poisson(random: Random, lambda: number): number {
  const limit = Math.exp(-lambda);
  let k = 0;
  let product = 1;
  do {
    k++;
    product *= random();
  } while (product > limit);
  return k - 1;
}

export interface KolmogorovSmirnov {
  /** Largest gap between the two empirical CDFs. */
  d: number;
  /** Asymptotic p-value for "both samples come from the same distribution". */
  p: number;
}

/** Two-sample Kolmogorov–Smirnov statistic and its asymptotic p-value. */
export function ksTest(a: readonly number[], b: readonly number[]): KolmogorovSmirnov {
  const x = [...a].sort((p, q) => p - q);
  const y = [...b].sort((p, q) => p - q);
  // Step through every distinct value so ties move both CDFs together (the data are integers).
  let i = 0;
  let j = 0;
  let d = 0;
  while (i < x.length && j < y.length) {
    const value = Math.min(x[i]!, y[j]!);
    while (i < x.length && x[i] === value) i++;
    while (j < y.length && y[j] === value) j++;
    d = Math.max(d, Math.abs(i / x.length - j / y.length));
  }
  const n = (x.length * y.length) / (x.length + y.length);
  const lambda = (Math.sqrt(n) + 0.12 + 0.11 / Math.sqrt(n)) * d;
  let p = 0;
  for (let k = 1; k <= 100; k++) p += 2 * (-1) ** (k - 1) * Math.exp(-2 * k * k * lambda * lambda);
  return { d, p: Math.min(1, Math.max(0, p)) };
}

export const popcount = (value: bigint): number =>
  [...value.toString(2)].filter((bit) => bit === "1").length;

export const mean = (values: readonly number[]): number =>
  values.reduce((sum, value) => sum + value, 0) / values.length;

export const round = (value: number, digits: number): number => Number(value.toFixed(digits));
