/** A recall's class (I, II or III) as a colored badge, with the class's meaning as its tooltip. */
import { Badge, type Tone } from "@/design";
import type { RecallClass } from "@/lib/api/types";
import { recallClassDescriptions, recallClassNames } from "@/lib/roles";

/** Class I is the most serious, so it gets the strongest color. */
const classTones: Record<RecallClass, Tone> = { 1: "danger", 2: "warning", 3: "info" };

export function RecallClassBadge({ classification }: { classification: RecallClass }) {
  return (
    <Badge tone={classTones[classification]} title={recallClassDescriptions[classification]}>
      {recallClassNames[classification]}
    </Badge>
  );
}
