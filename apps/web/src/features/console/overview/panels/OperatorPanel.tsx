/**
 * The network operator's Overview panel, "Consortium readiness": for each role, whether an
 * approved organization with active staff exists yet, linking to where the gap can be filled.
 */
import { CircleCheck, CircleDashed } from "lucide-react";
import { Link } from "react-router";
import { Card, CardHeader } from "@/design";
import { ROLES, type Role, type Workspace } from "@/lib/api/types";
import { roleName } from "@/lib/roles";

/** What each role does, shown while the role has no organization yet. */
const ROLE_JOBS: Partial<Record<Role, string>> = {
  manufacturer: "Registers lots",
  distributor: "Moves stock",
  pharmacy: "Dispenses",
  prescriber: "Issues permits",
  regulator: "Issues recalls",
  auditor: "Reviews records",
};

/** Whether every role the supply chain needs has an organization with active staff. */
export function OperatorPanel({ workspace }: { workspace: Workspace }) {
  const roles = ROLES.filter((role) => role !== "operator");
  const rows = roles.map((role) => ({
    role,
    orgCount: workspace.organizations.filter((organization) => organization.type === role).length,
    staffCount: workspace.actors.filter((actor) => actor.role === role && actor.active).length,
  }));
  const readyCount = rows.filter((row) => row.staffCount > 0).length;

  return (
    <Card className="mt-4">
      <CardHeader
        title="Consortium readiness"
        description={`${readyCount} of ${rows.length} roles have an approved organization with active staff.`}
      />
      <ul className="grid border-t border-border sm:grid-cols-2 lg:grid-cols-3">
        {rows.map(({ role, orgCount, staffCount }) => (
          <li key={role} className="border-b border-border last:border-0 sm:border-r">
            {/* With an organization in place, the next step is inviting its staff. */}
            <Link
              to={orgCount ? "/console/staff" : "/console/organizations"}
              className="flex items-start gap-2.5 px-5 py-3 transition-colors duration-150 ease-out hover:bg-surface-2/60"
            >
              {staffCount ? (
                <CircleCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
              ) : (
                <CircleDashed className="mt-0.5 size-4 shrink-0 text-fg-subtle" aria-hidden />
              )}
              <span className="min-w-0">
                <span className="block font-medium text-fg">{roleName(role)}</span>
                <span className="block text-sm text-fg-muted">
                  {roleSummary(role, orgCount, staffCount)}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** "2 organizations, 5 staff", or what the role does when it has no organization yet. */
function roleSummary(role: Role, orgCount: number, staffCount: number) {
  if (!orgCount) return `None yet. ${ROLE_JOBS[role]}.`;
  const organizations = orgCount === 1 ? "organization" : "organizations";
  return `${orgCount} ${organizations}, ${staffCount} staff`;
}
