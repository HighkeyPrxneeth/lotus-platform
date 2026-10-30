import { CircleCheck } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Button, Callout, Field, Input, QRCode, Select, Sheet, SheetContent } from "@/design";
import { errorMessage } from "@/lib/api/client";
import { useCreateInvitation } from "@/lib/api/queries";
import type { CreatedInvitation, Organization } from "@/lib/api/types";
import { formatDateMs } from "@/lib/format";
import { roleName } from "@/lib/roles";
import { CopyField } from "../shared/CopyField";

interface Errors {
  name?: string;
  email?: string;
  orgId?: string;
}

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
  const [errors, setErrors] = useState<Errors>({});
  const invite = useCreateInvitation();
  const organization = organizations.find((o) => o.id === orgId);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const next: Errors = {};
    if (!name.trim()) next.name = "Enter their name.";
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) next.email = "Enter a valid email address.";
    if (!organization) next.orgId = "Choose an organization.";
    setErrors(next);
    if (Object.keys(next).length || !organization) return;
    invite.mutate({
      name: name.trim(),
      email: email.trim(),
      orgId: organization.id,
      role: organization.type,
    });
  };

  const reset = () => {
    invite.reset();
    setName("");
    setEmail("");
  };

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
        {invite.data ? (
          <InvitationResult invitation={invite.data} name={name.trim()} onAnother={reset} />
        ) : organizations.length === 0 ? (
          <div className="p-4">
            <Callout tone="info" title="Approve an organization first">
              Every staff member belongs to an approved organization.
            </Callout>
          </div>
        ) : (
          <form id="invite-staff" onSubmit={submit} noValidate className="grid gap-4 p-4">
            <Field label="Name" required error={errors.name}>
              <Input value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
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
                onChange={(e) => setEmail(e.target.value)}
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
                options={organizations.map((o) => ({
                  value: o.id,
                  label: o.name,
                  description: roleName(o.type),
                }))}
              />
            </Field>
            {invite.isError && (
              <Callout tone="danger" title="The invitation wasn’t created">
                {errorMessage(invite.error)}
              </Callout>
            )}
          </form>
        )}
      </SheetContent>
    </Sheet>
  );
}
