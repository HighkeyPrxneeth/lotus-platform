import { Field, Input, Select, type SelectOption } from "@/design";
import { formatQuantity } from "@/lib/format";
import type { HeldLot } from "@/lib/console/supply";

export interface QuantityFieldProps {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  error?: string;
  hint?: string;
  /** Highest eligible quantity; enables the "Use all" shortcut. */
  max?: bigint;
}

export function QuantityField({
  label = "Quantity in base units",
  value,
  onChange,
  onBlur,
  error,
  hint,
  max,
}: QuantityFieldProps) {
  return (
    <Field
      label={label}
      required
      error={error}
      hint={hint ?? (max !== undefined ? `${formatQuantity(max)} eligible` : undefined)}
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

export interface LotPickerProps {
  label?: string;
  lots: HeldLot[];
  value: string;
  onChange: (lotId: string) => void;
  error?: string;
  hint?: string;
  /** What to show under each lot, usually the eligible units. */
  describe: (held: HeldLot) => string;
}

export function LotPicker({
  label = "Lot",
  lots,
  value,
  onChange,
  error,
  hint,
  describe,
}: LotPickerProps) {
  const options: SelectOption[] = lots.map((held) => ({
    value: held.lot.id,
    label: `${held.lot.name} · lot ${held.lot.lotNumber}`,
    description: describe(held),
  }));
  return (
    <Field label={label} required error={error} hint={hint}>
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
