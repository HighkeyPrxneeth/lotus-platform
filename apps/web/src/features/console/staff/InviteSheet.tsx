/**
 * The "Invite staff" side sheet for the network operator. It creates a one-time invitation link
 * (shown once, as text and a QR code) for a person to join an organization; their role comes
 * from the organization's type.
 */
import { CircleCheck } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { Button, Callout, Field, Input, QRCode, Select, Sheet, SheetContent } from "@/design";
import { errorMessage } from "@/lib/api/client";
import { useCreateInvitation } from "@/lib/api/queries";
import type { CreatedInvitation, Organization } from "@/lib/api/types";
import { formatDateMs } from "@/lib/format";
import { roleName } from "@/lib/roles";
import { CopyField } from "../shared/CopyField";

interface InviteErrors {
  name?: string;
  email?: string;
  orgId?: string;
}

function inviteErrors(
  name: string,
  email: string,
  organization: Organization | undefined,
): InviteErrors {
  const errors: InviteErrors = {};
  if (!name.trim()) errors.name = "Enter their name.";
  // A light check: something@something.something, with no spaces.
  if (!/^\S+@\S+\.\S+$/.test(email.trim())) errors.email = "Enter a valid email address.";
  if (!organization) errors.orgId = "Choose an organization.";
  return errors;
}

/** The created invitation: its link as a QR code and as text to copy. */
function InvitationResult({
  invitation,
  name,
  onAnother,
}: {
  invitation: CreatedInvitation;
  name: string;
  onAnother: () => void;
}) {
  const link = `${window.location.origin}${invitation.url}`;
  return (
    <div className="grid gap-4 p-4">
      <Callout
        tone="success"
        icon={<CircleCheck aria-hidden />}
        title={`Invitation ready for ${name}`}
      >
        Send this link yourself. It’s shown only now, and expires on{" "}
        {formatDateMs(invitation.expiresAt)}.
      </Callout>
      <div className="flex justify-center">
        <QRCode value={link} size={200} label="Invitation link QR code" className="max-w-full" />
      </div>
      <CopyField label="Invitation link" value={link} buttonLabel="Copy link" />
      <div>
        <Button variant="secondary" onClick={onAnother}>
          Invite someone else
        </Button>
      </div>
    </div>
  );
}

export function InviteSheet({
  open,
  onOpenChange,
  organizations,
  initialOrgId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizations: Organization[];
  initialOrgId: string;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [orgId, setOrgId] = useState(initialOrgId);
  const [errors, setErrors] = useState<InviteErrors>({});
  const invite = useCreateInvitation();
  const organization = organizations.find((candidate) => candidate.id === orgId);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const nextErrors = inviteErrors(name, email, organization);
    setErrors(nextErrors);
    // `!organization` repeats a check above so TypeScript knows it is set below.
    if (Object.keys(nextErrors).length || !organization) return;
    invite.mutate({
      name: name.trim(),
      email: email.trim(),
      orgId: organization.id,
      role: organization.type,
    });
  };

  // Back to the form for another person; the organization stays chosen.
  const inviteAnother = () => {
    invite.reset();
    setName("");
    setEmail("");
  };

  let body: ReactNode;
  if (invite.data) {
    body = (
      <InvitationResult invitation={invite.data} name={name.trim()} onAnother={inviteAnother} />
    );
  } else if (organizations.length === 0) {
    body = (
      <div className="p-4">
        <Callout tone="info" title="Approve an organization first">
          Every staff member belongs to an approved organization.
        </Callout>
      </div>
    );
  } else {
    body = (
      <form id="invite-staff" onSubmit={submit} noValidate className="grid gap-4 p-4">
        <Field label="Name" required error={errors.name}>
          <Input
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoComplete="off"
          />
        </Field>
        <Field
          label="Email"
          required
          error={errors.email}
          hint="Used to sign in. No message is sent to it."
        >
          <Input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="off"
          />
        </Field>
        <Field
          label="Organization"
          required
          error={errors.orgId}
          hint={organization ? `Role: ${roleName(organization.type)}` : undefined}
        >
          <Select
            value={orgId}
            onValueChange={setOrgId}
            placeholder="Choose an organization"
            options={organizations.map((option) => ({
              value: option.id,
              label: option.name,
              description: roleName(option.type),
            }))}
          />
        </Field>
        {invite.isError && (
          <Callout tone="danger" title="The invitation wasn’t created">
            {errorMessage(invite.error)}
          </Callout>
        )}
      </form>
    );
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        title="Invite staff"
        description="Their role comes from the organization you choose."
        footer={
          invite.data ? undefined : (
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" form="invite-staff" loading={invite.isPending}>
                Create invitation
              </Button>
            </div>
          )
        }
      >
        {body}
      </SheetContent>
    </Sheet>
  );
}
