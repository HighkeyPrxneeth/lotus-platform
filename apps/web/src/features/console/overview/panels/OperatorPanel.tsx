import { CircleCheck, CircleDashed } from "lucide-react";
import { Link } from "react-router";
import { Card, CardHeader } from "@/design";
import { ROLES, type Role, type Workspace } from "@/lib/api/types";
import { roleName } from "@/lib/roles";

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
  const rows = roles.map((role) => {
    const orgs = workspace.organizations.filter((o) => o.type === role);
    const staff = workspace.actors.filter((a) => a.role === role && a.active).length;
    return { role, orgs: orgs.length, staff };
  });
  const ready = rows.filter((row) => row.staff > 0).length;

  return (
    <Card className="mt-4">
      <CardHeader
        title="Consortium readiness"
        description={`${ready} of ${rows.length} roles have an approved organization with active staff.`}
      />
      <ul className="grid border-t border-border sm:grid-cols-2 lg:grid-cols-3">
        {rows.map(({ role, orgs, staff }) => (
          <li key={role} className="border-b border-border last:border-0 sm:border-r">
            <Link
              to={orgs ? "/console/staff" : "/console/organizations"}
              className="flex items-start gap-2.5 px-5 py-3 transition-colors duration-150 ease-out hover:bg-surface-2/60"
            >
              {staff ? (
                <CircleCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
              ) : (
                <CircleDashed className="mt-0.5 size-4 shrink-0 text-fg-subtle" aria-hidden />
              )}
              <span className="min-w-0">
                <span className="block font-medium text-fg">{roleName(role)}</span>
                <span className="block text-sm text-fg-muted">
                  {orgs
                    ? `${orgs} ${orgs === 1 ? "organization" : "organizations"}, ${staff} staff`
                    : `None yet. ${ROLE_JOBS[role]}.`}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}
