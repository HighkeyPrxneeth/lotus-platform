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
    const staff = (id: string) => actors?.filter((a) => a.orgId === id && a.active).length ?? 0;
    return [
      {
        id: "name",
        header: "Organization",
        primary: true,
        sortValue: (o) => o.name,
        cell: (o) => (
          <div className="min-w-0">
            <div className="truncate font-medium text-fg">{o.name}</div>
            <div className="truncate text-sm font-normal text-fg-subtle">{o.facility}</div>
          </div>
        ),
      },
      {
        id: "type",
        header: "Type",
        sortValue: (o) => roleName(o.type),
        cell: (o) => <Badge>{roleName(o.type)}</Badge>,
      },
      {
        id: "region",
        header: "Region",
        align: "right",
        sortValue: (o) => o.region,
        cell: (o) => o.region,
      },
      {
        id: "staff",
        header: "Active staff",
        align: "right",
        sortValue: (o) => staff(o.id),
        cell: (o) => staff(o.id),
      },
      {
        id: "status",
        header: "Status",
        cell: () => <StatusPill tone="success">Approved</StatusPill>,
      },
      {
        id: "action",
        header: <span className="sr-only">Action</span>,
        align: "right",
        hideOnMobile: true,
        cell: (o) => (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => navigate(`/console/staff?org=${encodeURIComponent(o.id)}`)}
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
