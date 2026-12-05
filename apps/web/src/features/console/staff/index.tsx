/**
 * "Staff access" for the network operator: every staff account with its role, organization and
 * status, invitations still waiting to be accepted, and the sheets to invite or revoke someone.
 */
import { MailX, UserPlus, Users } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import {
  Button,
  Callout,
  DataTable,
  EmptyState,
  PageHeader,
  Section,
  StatusPill,
  type Column,
} from "@/design";
import { useInvitations, useWorkspace } from "@/lib/api/queries";
import type { Actor, Organization, PendingInvitation, Workspace } from "@/lib/api/types";
import { formatDateMs } from "@/lib/format";
import { roleName } from "@/lib/roles";
import { InviteSheet } from "./InviteSheet";
import { RevokeDialog } from "./RevokeDialog";

function staffColumns(workspace: Workspace, onRevoke: (actor: Actor) => void): Column<Actor>[] {
  // Staff with no organization run the network itself, so they belong to the consortium as a whole.
  const organizationName = (actor: Actor) =>
    workspace.organizations.find((org) => org.id === actor.orgId)?.name ?? "Consortium";
  return [
    {
      id: "name",
      header: "Name",
      primary: true,
      sortValue: (actor) => actor.name,
      cell: (actor) => <span className="font-medium text-fg">{actor.name}</span>,
    },
    {
      id: "role",
      header: "Role",
      sortValue: (actor) => roleName(actor.role),
      cell: (actor) => roleName(actor.role),
    },
    {
      id: "organization",
      header: "Organization",
      sortValue: organizationName,
      cell: organizationName,
    },
    {
      id: "status",
      header: "Status",
      sortValue: (actor) => (actor.active ? 0 : 1),
      cell: (actor) =>
        actor.active ? (
          <StatusPill tone="success">Active</StatusPill>
        ) : (
          <StatusPill tone="danger">Revoked</StatusPill>
        ),
    },
    {
      id: "action",
      header: <span className="sr-only">Action</span>,
      align: "right",
      // Only active accounts can be revoked, and never your own.
      cell: (actor) =>
        actor.active && actor.id !== workspace.user.id ? (
          <Button size="sm" variant="ghost" onClick={() => onRevoke(actor)}>
            Revoke
          </Button>
        ) : null,
    },
  ];
}

const invitationColumns = (organizations: Organization[]): Column<PendingInvitation>[] => [
  {
    id: "name",
    header: "Name",
    primary: true,
    cell: (invitation) => <span className="font-medium text-fg">{invitation.name}</span>,
  },
  { id: "email", header: "Email", cell: (invitation) => invitation.email },
  {
    id: "org",
    header: "Organization",
    cell: (invitation) =>
      organizations.find((org) => org.id === invitation.orgId)?.name ?? "Unassigned",
  },
  {
    id: "expires",
    header: "Expires",
    cell: (invitation) => formatDateMs(invitation.expires),
  },
];

export default function StaffSection() {
  const workspaceQuery = useWorkspace();
  const workspace = workspaceQuery.data;
  // Invitations are loaded only for the operator, so the request waits until the role is known.
  const pendingInvitations = useInvitations(workspace?.user.role === "operator");
  const [searchParams, setSearchParams] = useSearchParams();
  const [inviting, setInviting] = useState(false);
  const [inviteOrgId, setInviteOrgId] = useState("");
  // The invite sheet's key: raised for each new invitation so the form starts empty.
  const [inviteKey, setInviteKey] = useState(0);
  const [revoking, setRevoking] = useState<Actor | null>(null);

  const startInvite = (orgId = "") => {
    setInviteOrgId(orgId);
    setInviteKey((key) => key + 1);
    setInviting(true);
  };

  // A link from the Organizations screen (?org=) opens the sheet for that organization, then the
  // URL is cleared so a reload doesn't open it again.
  const linkedOrgId = searchParams.get("org");
  useEffect(() => {
    if (!linkedOrgId) return;
    setInviteOrgId(linkedOrgId);
    setInviteKey((key) => key + 1);
    setInviting(true);
    setSearchParams({}, { replace: true });
  }, [linkedOrgId, setSearchParams]);

  const columns = useMemo(
    () => (workspace ? staffColumns(workspace, setRevoking) : []),
    [workspace],
  );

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
        rows={workspace?.actors}
        rowKey={(actor) => actor.id}
        loading={workspaceQuery.isPending}
        initialSort={{ id: "name", direction: "asc" }}
        empty={
          <EmptyState
            icon={<Users aria-hidden />}
            title="No staff enrolled yet"
            description="People appear here once they accept an invitation. Approve an organization first, then invite its staff."
          />
        }
      />
      {pendingInvitations.data && pendingInvitations.data.length > 0 && (
        <Section
          title="Invitations waiting"
          description="Each link works once and can’t be shown again, because only its hash is kept."
          className="mt-6"
        >
          <DataTable
            caption="Invitations waiting to be accepted"
            columns={invitationColumns(workspace?.organizations ?? [])}
            rows={pendingInvitations.data}
            rowKey={(invitation) => invitation.email}
          />
        </Section>
      )}
      <InviteSheet
        key={inviteKey}
        open={inviting}
        onOpenChange={setInviting}
        organizations={workspace?.organizations ?? []}
        initialOrgId={inviteOrgId}
      />
      <RevokeDialog actor={revoking} onClose={() => setRevoking(null)} />
    </>
  );
}
