import { useState } from "react";
import { Link } from "react-router";
import { Callout, Field, QrScanner, Select } from "@/design";
import type { Lot, Workspace } from "@/lib/api/types";
import { formatQuantity } from "@/lib/format";
import { PackCodeError, parsePackCode } from "@/lib/console/pack-code";
import { heldLots, lotState, stockOf, toUnits } from "@/lib/console/supply";

/** Finds the scanned lot in the registry, preferring one this pharmacy holds. */
function findLot(workspace: Workspace, text: string): Lot | null {
  const pack = parsePackCode(text);
  const matches = workspace.lots.filter(
    (lot) =>
      lot.code === pack.code &&
      lot.namespace === pack.namespace &&
      lot.lotNumber === pack.lotNumber,
  );
  return matches.find((lot) => stockOf(workspace, lot.id)) ?? matches[0] ?? null;
}

const stateNote = { recalled: "Recalled", expired: "Expired", active: "" };

export function PackStep({
  workspace,
  onPack,
}: {
  workspace: Workspace;
  onPack: (lot: Lot) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const held = heldLots(
    workspace,
    ({ stock }) => toUnits(stock.available) > 0n || toUnits(stock.quarantine) > 0n,
  );

  const read = (text: string) => {
    try {
      const lot = findLot(workspace, text);
      if (!lot) return setError("This pack isn’t registered on LOTUS. Don’t dispense it.");
      setError(null);
      onPack(lot);
    } catch (failure) {
      setError(failure instanceof PackCodeError ? failure.message : "This code couldn’t be read.");
    }
  };

  return (
    <div className="grid gap-3">
      <QrScanner
        onResult={read}
        scanLabel="Scan shelf pack"
        pasteLabel="Paste the pack code"
        pastePlaceholder="Paste a pack link or code"
      />
      {error && <Callout tone="danger">{error}</Callout>}
      {held.length > 0 ? (
        <Field label="No pack code? Choose the lot from your stock">
          <Select
            placeholder="Choose a held lot"
            options={held.map(({ lot, stock }) => {
              const state = lotState(lot);
              return {
                value: lot.id,
                label: `${lot.name} · lot ${lot.lotNumber}`,
                description:
                  state === "active"
                    ? `${formatQuantity(stock.available)} available`
                    : stateNote[state],
              };
            })}
            onValueChange={(id) => {
              const lot = workspace.lots.find((item) => item.id === id);
              if (lot) onPack(lot);
            }}
          />
        </Field>
      ) : (
        <Callout tone="info" title="No stock on your shelves yet">
          Accept a delivery in{" "}
          <Link to="/console/incoming" className="font-medium text-accent-text underline">
            Incoming
          </Link>{" "}
          before dispensing.
        </Callout>
      )}
    </div>
  );
}
