/**
 * "Organizations" for the network operator: every approved organization in the consortium (the
 * group of companies sharing this ledger), with its type, region and active staff count.
 */
import { Building2, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { useNavigate } from "react-router";
import {
  Badge,
  Button,
  DataTable,
  EmptyState,
  PageHeader,
  StatusPill,
  type Column,
} from "@/design";
import { useWorkspace } from "@/lib/api/queries";
import type { Organization } from "@/lib/api/types";
import { roleName } from "@/lib/roles";
import { ApproveOrganizationSheet } from "./ApproveOrganizationSheet";

export default function OrganizationsSection() {
  const workspace = useWorkspace();
  const navigate = useNavigate();
  const [approving, setApproving] = useState(false);
  const actors = workspace.data?.actors;

  const columns = useMemo<Column<Organization>[]>(() => {
    const activeStaffCount = (orgId: string) =>
      actors?.filter((actor) => actor.orgId === orgId && actor.active).length ?? 0;
    return [
      {
        id: "name",
        header: "Organization",
        primary: true,
        sortValue: (organization) => organization.name,
        cell: (organization) => (
          <div className="min-w-0">
            <div className="truncate font-medium text-fg">{organization.name}</div>
            <div className="truncate text-sm font-normal text-fg-subtle">
              {organization.facility}
            </div>
          </div>
        ),
      },
      {
        id: "type",
        header: "Type",
        sortValue: (organization) => roleName(organization.type),
        cell: (organization) => <Badge>{roleName(organization.type)}</Badge>,
      },
      {
        id: "region",
        header: "Region",
        align: "right",
        sortValue: (organization) => organization.region,
        cell: (organization) => organization.region,
      },
      {
        id: "staff",
        header: "Active staff",
        align: "right",
        sortValue: (organization) => activeStaffCount(organization.id),
        cell: (organization) => activeStaffCount(organization.id),
      },
      {
        id: "status",
        header: "Status",
        // An organization exists on the ledger only once approved, so every row is approved.
        cell: () => <StatusPill tone="success">Approved</StatusPill>,
      },
      {
        id: "action",
        header: <span className="sr-only">Action</span>,
        align: "right",
        hideOnMobile: true,
        cell: (organization) => (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => navigate(`/console/staff?org=${encodeURIComponent(organization.id)}`)}
          >
            Invite staff
          </Button>
        ),
      },
    ];
  }, [actors, navigate]);

  return (
    <>
      <PageHeader
        title="Organizations"
        description="The approved organizations in this consortium. Each one’s type decides what its staff can do."
        actions={
          <Button onClick={() => setApproving(true)} leadingIcon={<Plus aria-hidden />}>
            Approve organization
          </Button>
        }
      />
      <DataTable
        caption="Approved organizations"
        columns={columns}
        rows={workspace.data?.organizations}
        rowKey={(organization) => organization.id}
        loading={workspace.isPending}
        initialSort={{ id: "name", direction: "asc" }}
        empty={
          <EmptyState
            icon={<Building2 aria-hidden />}
            title="No organizations yet"
            description="Approve a manufacturer, distributor, pharmacy, prescriber, regulator or auditor. You can then invite its staff."
            action={
              <Button variant="secondary" onClick={() => setApproving(true)}>
                Approve the first organization
              </Button>
            }
          />
        }
      />
      <ApproveOrganizationSheet open={approving} onOpenChange={setApproving} />
    </>
  );
}
