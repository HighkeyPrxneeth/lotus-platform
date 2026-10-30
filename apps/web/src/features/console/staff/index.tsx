import { MailX, UserPlus, Users } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import {
  Button,
  Callout,
  DataTable,
  EmptyState,
  PageHeader,
  StatusPill,
  type Column,
} from "@/design";
import { useWorkspace } from "@/lib/api/queries";
import type { Actor, Workspace } from "@/lib/api/types";
import { roleName } from "@/lib/roles";
import { InviteSheet } from "./InviteSheet";
import { RevokeDialog } from "./RevokeDialog";

function columnsFor(workspace: Workspace, onRevoke: (actor: Actor) => void): Column<Actor>[] {
  const organization = (actor: Actor) =>
    workspace.organizations.find((o) => o.id === actor.orgId)?.name ?? "Consortium";
  return [
    {
      id: "name",
      header: "Name",
      primary: true,
      sortValue: (a) => a.name,
      cell: (a) => <span className="font-medium text-fg">{a.name}</span>,
    },
    {
      id: "role",
      header: "Role",
      sortValue: (a) => roleName(a.role),
      cell: (a) => roleName(a.role),
    },
    {
      id: "organization",
      header: "Organization",
      sortValue: organization,
      cell: organization,
    },
    {
      id: "status",
      header: "Status",
      sortValue: (a) => (a.active ? 0 : 1),
      cell: (a) =>
        a.active ? (
          <StatusPill tone="success">Active</StatusPill>
        ) : (
          <StatusPill tone="danger">Revoked</StatusPill>
        ),
    },
    {
      id: "action",
      header: <span className="sr-only">Action</span>,
      align: "right",
      cell: (a) =>
        a.active && a.id !== workspace.user.id ? (
          <Button size="sm" variant="ghost" onClick={() => onRevoke(a)}>
            Revoke
          </Button>
        ) : null,
    },
  ];
}

export default function StaffSection() {
  const workspace = useWorkspace();
  const data = workspace.data;
  const [params, setParams] = useSearchParams();
  const [inviting, setInviting] = useState(false);
  const [inviteOrg, setInviteOrg] = useState("");
  const [inviteKey, setInviteKey] = useState(0);
  const [revoking, setRevoking] = useState<Actor | null>(null);

  const startInvite = (orgId = "") => {
    setInviteOrg(orgId);
    setInviteKey((key) => key + 1);
    setInviting(true);
  };

  const linkedOrg = params.get("org");
  useEffect(() => {
    if (!linkedOrg) return;
    setInviteOrg(linkedOrg);
    setInviteKey((key) => key + 1);
    setInviting(true);
    setParams({}, { replace: true });
  }, [linkedOrg, setParams]);

  const columns = useMemo(() => (data ? columnsFor(data, setRevoking) : []), [data]);

  return (
    <>
      <PageHeader
        title="Staff access"
        description="Invite people into an approved organization, and revoke access when they leave."
        actions={
          <Button onClick={() => startInvite()} leadingIcon={<UserPlus aria-hidden />}>
            Invite staff
          </Button>
        }
      />
      <Callout
        tone="neutral"
        icon={<MailX aria-hidden />}
        title="LOTUS doesn’t send email"
        className="mb-4"
      >
        You create a private invitation link and share it yourself. Each person sets their own
        password, and the link works once within seven days.
      </Callout>
      <DataTable
        caption="Staff accounts"
        columns={columns}
        rows={data?.actors}
        rowKey={(actor) => actor.id}
        loading={workspace.isPending}
        initialSort={{ id: "name", direction: "asc" }}
        empty={
          <EmptyState
            icon={<Users aria-hidden />}
            title="No staff enrolled yet"
            description="People appear here once they accept an invitation. Approve an organization first, then invite its staff."
          />
        }
      />
      <p className="mt-3 text-sm text-fg-muted">
        Invitations waiting to be accepted aren’t listed, because only a hash of each link is kept.
      </p>
      <InviteSheet
        key={inviteKey}
        open={inviting}
        onOpenChange={setInviting}
        organizations={data?.organizations ?? []}
        initialOrgId={inviteOrg}
      />
      <RevokeDialog actor={revoking} onClose={() => setRevoking(null)} />
    </>
  );
}
