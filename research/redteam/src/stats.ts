/** Deterministic helpers shared by the attack simulations: seeded randomness and statistics. */
import { createHash } from "node:crypto";
import { FIELD } from "@lotus/domain/crypto";

/** A function that returns a number in [0, 1) on each call, like Math.random but repeatable. */
export type Random = () => number;

/**
 * A reproducible patient secret: SHA-256 of a label reduced into the BN254 field (the numbers
 * modulo the large prime that the proof system's elliptic curve, BN254, works over). Uniform
 * enough for statistics, and it makes every run of a simulation see the same commitments.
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

interface KolmogorovSmirnov {
  /** Largest gap between the two empirical CDFs. */
  d: number;
  /** Asymptotic p-value for "both samples come from the same distribution". */
  p: number;
}

/**
 * Two-sample Kolmogorov–Smirnov (KS) test: do two samples look drawn from the same distribution?
 * The statistic d is the largest gap between their empirical CDFs (the share of each sample at or
 * below a value); a small p-value means the gap is too large to be chance.
 */
export function ksTest(a: readonly number[], b: readonly number[]): KolmogorovSmirnov {
  const sortedA = [...a].sort((left, right) => left - right);
  const sortedB = [...b].sort((left, right) => left - right);
  // Step through every distinct value so ties move both CDFs together (the data are integers).
  // i and j count the values of each sample at or below the current value.
  let i = 0;
  let j = 0;
  let d = 0;
  while (i < sortedA.length && j < sortedB.length) {
    const value = Math.min(sortedA[i]!, sortedB[j]!);
    while (i < sortedA.length && sortedA[i] === value) i++;
    while (j < sortedB.length && sortedB[j] === value) j++;
    d = Math.max(d, Math.abs(i / sortedA.length - j / sortedB.length));
  }
  // The asymptotic Kolmogorov distribution, with the usual small-sample correction to lambda.
  const n = (sortedA.length * sortedB.length) / (sortedA.length + sortedB.length);
  const lambda = (Math.sqrt(n) + 0.12 + 0.11 / Math.sqrt(n)) * d;
  let p = 0;
  for (let k = 1; k <= 100; k++) p += 2 * (-1) ** (k - 1) * Math.exp(-2 * k * k * lambda * lambda);
  return { d, p: Math.min(1, Math.max(0, p)) };
}

/** How many bits of a number are 1. */
export const popcount = (value: bigint): number =>
  [...value.toString(2)].filter((bit) => bit === "1").length;

export const mean = (values: readonly number[]): number =>
  values.reduce((sum, value) => sum + value, 0) / values.length;

/** Rounds to `digits` decimal places. */
export const round = (value: number, digits: number): number => Number(value.toFixed(digits));
