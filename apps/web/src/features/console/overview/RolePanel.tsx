// Picks the overview panel for the signed-in role: prescriber, regulator, operator or auditor.
import type { Workspace } from "@/lib/api/types";
import { AuditorPanel } from "./panels/AuditorPanel";
import { OperatorPanel } from "./panels/OperatorPanel";
import { PrescriberPanel } from "./panels/PrescriberPanel";
import { RegulatorPanel } from "./panels/RegulatorPanel";

/**
 * The part of the overview that depends on what this role has to do next. Supply roles have no
 * panel here: their next actions appear lower on the page, beside the custody trail.
 */
export function RolePanel({ workspace }: { workspace: Workspace }) {
  switch (workspace.user.role) {
    case "prescriber":
      return <PrescriberPanel workspace={workspace} />;
    case "regulator":
      return <RegulatorPanel workspace={workspace} />;
    case "operator":
      return <OperatorPanel workspace={workspace} />;
    case "auditor":
      return <AuditorPanel />;
    default:
      return null;
  }
}
