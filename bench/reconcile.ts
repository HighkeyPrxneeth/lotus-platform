// Compares what Caliper counted as committed with what the ledger holds afterwards: units dispensed
// on this run's lots, and lots registered by the register-lot rounds. A mismatch fails the run.
import type { GatewayConfig } from "../network/lib/identities.ts";
import { SMOKE_CHANNEL } from "../network/lib/settings.ts";
import { decode, Gateways } from "../network/test/support.ts";
import type { Round } from "./plan.ts";
import type { Fixture, Staff } from "./prepare.ts";
import type { RoundResult } from "./report.ts";

interface Reconciliation {
  fills: { caliper: number; ledger: number };
  registrations: { caliper: number; ledger: number };
  matches: boolean;
}

export async function reconcile(
  config: GatewayConfig,
  plan: readonly Round[],
  results: readonly RoundResult[],
  fixture: Fixture,
  staff: readonly Staff[],
): Promise<Reconciliation> {
  const fillsPerTx = new Map(plan.map((round) => [round.label, round.fills]));
  /** Fills (or registrations) Caliper saw committed in rounds of these kinds. */
  const committed = (...kinds: string[]) =>
    results
      .filter((result) => kinds.includes(result.kind))
      .reduce((sum, result) => sum + result.succeeded * fillsPerTx.get(result.label)!, 0);

  const gateways = new Gateways();
  try {
    /** The ledger as one staff member sees it. */
    const view = async (id: string) => {
      const { identity } = staff.find((member) => member.id === id)!;
      const contract = gateways.contract(identity, SMOKE_CHANNEL, config.chaincode);
      return decode(await contract.evaluateTransaction("Snapshot"));
    };
    let fills = 0;
    const runLots = new Set(
      fixture.workers.flatMap(({ slots }) =>
        Object.values(slots)
          .flat()
          .map((slot) => slot.lotId),
      ),
    );
    for (const { pharmacy } of fixture.workers) {
      const { stocks } = await view(pharmacy);
      for (const stock of stocks as { lotId: string; dispensed: string }[])
        if (runLots.has(stock.lotId)) fills += Number(stock.dispensed);
    }
    const { lots } = await view(fixture.manufacturer.id);
    // Lots registered inside the measured rounds carry this prefix (see workloads/lotus.cjs).
    const prefix = `${fixture.runId}-load-`;
    const registered = (lots as { lotNumber: string }[]).filter((lot) =>
      lot.lotNumber.startsWith(prefix),
    ).length;
    const report = {
      fills: { caliper: committed("dispense", "dispense-batch"), ledger: fills },
      registrations: { caliper: committed("register-lot"), ledger: registered },
    };
    return {
      ...report,
      matches:
        report.fills.caliper === report.fills.ledger &&
        report.registrations.caliper === report.registrations.ledger,
    };
  } finally {
    gateways.close();
  }
}
