import { Badge, type Tone } from "@/design";
import type { RecallClass } from "@/lib/api/types";
import { recallClassDescriptions, recallClassNames } from "@/lib/roles";

const tones: Record<RecallClass, Tone> = { 1: "danger", 2: "warning", 3: "info" };

export function RecallClassBadge({ classification }: { classification: RecallClass }) {
  return (
    <Badge tone={tones[classification]} title={recallClassDescriptions[classification]}>
      {recallClassNames[classification]}
    </Badge>
  );
}
