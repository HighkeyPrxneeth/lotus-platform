/**
 * Form fields shared by the supply sheets: a quantity in base units, a lot picker and an
 * organization picker.
 */
import { Field, Input, Select, type SelectOption } from "@/design";
import { formatQuantity } from "@/lib/format";
import type { HeldLot } from "@/lib/console/supply";

interface QuantityFieldProps {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  error?: string;
  hint?: string;
  /** Highest eligible quantity; enables the "Use all" shortcut. */
  max?: bigint;
}

/** A whole-number quantity, with a "Use all" shortcut when the most that can be used is known. */
export function QuantityField({
  label = "Quantity in base units",
  value,
  onChange,
  onBlur,
  error,
  hint,
  max,
}: QuantityFieldProps) {
  const eligibleHint = max !== undefined ? `${formatQuantity(max)} eligible` : undefined;
  return (
    <Field
      label={label}
      required
      error={error}
      hint={hint ?? eligibleHint}
      aside={
        max !== undefined && max > 0n ? (
          <button
            type="button"
            className="font-medium text-accent-text hover:underline"
            onClick={() => onChange(max.toString())}
          >
            Use all
          </button>
        ) : undefined
      }
    >
      <Input
        inputMode="numeric"
        autoComplete="off"
        value={value}
        onBlur={onBlur}
        onChange={(event) => onChange(event.target.value)}
        className="tabular-nums"
      />
    </Field>
  );
}

interface LotPickerProps {
  label?: string;
  lots: HeldLot[];
  value: string;
  onChange: (lotId: string) => void;
  error?: string;
  /** What to show under each lot, usually the eligible units. */
  describe: (held: HeldLot) => string;
}

/** Picks one of the lots this organization holds. */
export function LotPicker({
  label = "Lot",
  lots,
  value,
  onChange,
  error,
  describe,
}: LotPickerProps) {
  const options: SelectOption[] = lots.map((held) => ({
    value: held.lot.id,
    label: `${held.lot.name} · lot ${held.lot.lotNumber}`,
    description: describe(held),
  }));
  return (
    <Field label={label} required error={error}>
      <Select
        options={options}
        value={value}
        onValueChange={onChange}
        placeholder={lots.length ? "Choose a lot" : "No eligible lots"}
        disabled={!lots.length}
      />
    </Field>
  );
}

/** Picks a receiving organization, showing each one's facility. */
export function OrgPicker({
  label,
  organizations,
  value,
  onChange,
  error,
  hint,
}: {
  label: string;
  organizations: { id: string; name: string; facility: string }[];
  value: string;
  onChange: (id: string) => void;
  error?: string;
  hint?: string;
}) {
  return (
    <Field label={label} required error={error} hint={hint}>
      <Select
        options={organizations.map((org) => ({
          value: org.id,
          label: org.name,
          description: org.facility,
        }))}
        value={value}
        onValueChange={onChange}
        placeholder={organizations.length ? "Choose an organization" : "None approved yet"}
        disabled={!organizations.length}
      />
    </Field>
  );
}
