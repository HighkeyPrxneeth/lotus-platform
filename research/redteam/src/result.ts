// The shape every attack simulation returns; run.ts writes these to results.json and REPORT.md.

/**
 * How an attack ended:
 * - resisted: the attack fails outright
 * - mitigated: the attack works against a naive design and a LOTUS control removes it
 * - residual-risk: the attack partly works; the result quantifies by how much
 * - trust-boundary: the attack works only if parties LOTUS trusts collude
 * - leak / investigate: the simulation found a problem
 */
export type Outcome =
  "resisted" | "mitigated" | "residual-risk" | "trust-boundary" | "leak" | "investigate";

export interface AttackResult {
  id: string;
  name: string;
  /** What the adversary does and what it would learn or gain if it succeeded. */
  scenario: string;
  outcome: Outcome;
  /** One plain-language sentence stating what the measurement shows. */
  finding: string;
  /** Raw measurements behind the finding. */
  metrics: Record<string, unknown>;
}
