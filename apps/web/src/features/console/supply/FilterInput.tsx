import { Search } from "lucide-react";
import { Input } from "@/design";

/** Narrows a table by medicine, code or lot number. */
export function FilterInput({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
}) {
  return (
    <div className="w-full sm:w-64">
      <Input
        type="search"
        aria-label={label}
        placeholder={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        leadingIcon={<Search aria-hidden />}
      />
    </div>
  );
}

export const matchesLot = (
  lot: { name: string; code: string; lotNumber: string } | undefined,
  query: string,
) => {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  if (!lot) return false;
  return [lot.name, lot.code, lot.lotNumber].some((part) => part.toLowerCase().includes(needle));
};
