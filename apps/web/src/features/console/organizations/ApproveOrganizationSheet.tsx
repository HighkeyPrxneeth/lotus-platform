import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { Button, Callout, Field, Input, Select, Sheet, SheetContent, toast } from "@/design";
import { errorMessage } from "@/lib/api/client";
import { useCommand } from "@/lib/api/queries";
import { ROLES, type Organization } from "@/lib/api/types";
import { roleName } from "@/lib/roles";

const TYPES = ROLES.filter((role) => role !== "operator");
const MAX_REGION = 65_535;

interface Errors {
  name?: string;
  type?: string;
  facility?: string;
  region?: string;
}

export function ApproveOrganizationSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const navigate = useNavigate();
  const command = useCommand<{ organization: Organization }>();
  const [name, setName] = useState("");
  const [type, setType] = useState("");
  const [facility, setFacility] = useState("Main facility");
  const [region, setRegion] = useState("1");
  const [errors, setErrors] = useState<Errors>({});

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const next: Errors = {};
    if (!name.trim()) next.name = "Enter the organization’s name.";
    if (!type) next.type = "Choose what kind of organization this is.";
    if (!facility.trim()) next.facility = "Enter a facility name.";
    const regionCode = Number(region);
    if (region === "" || !Number.isInteger(regionCode) || regionCode < 0 || regionCode > MAX_REGION)
      next.region = `Enter a whole number from 0 to ${MAX_REGION}.`;
    setErrors(next);
    if (Object.keys(next).length) return;
    command.mutate(
      {
        name: "createOrganization",
        payload: { name: name.trim(), type, facility: facility.trim(), region: regionCode },
      },
      {
        onSuccess: ({ result }) => {
          const { organization } = result;
          toast.success(`${organization.name} approved`, {
            description: "You can now invite its staff.",
            action: {
              label: "Invite",
              onClick: () => navigate(`/console/staff?org=${encodeURIComponent(organization.id)}`),
            },
          });
          setName("");
          setType("");
          onOpenChange(false);
        },
      },
    );
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        title="Approve an organization"
        description="Approval is recorded on the ledger and gives the organization its role."
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" form="approve-organization" loading={command.isPending}>
              {command.isPending ? "Waiting for the ledger" : "Approve organization"}
            </Button>
          </div>
        }
      >
        <form id="approve-organization" onSubmit={submit} noValidate className="grid gap-4 p-4">
          <Field label="Organization name" required error={errors.name}>
            <Input value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
          </Field>
          <Field label="Type" required error={errors.type} hint="This can’t be changed later.">
            <Select
              value={type}
              onValueChange={setType}
              placeholder="Choose a type"
              options={TYPES.map((value) => ({ value, label: roleName(value) }))}
            />
          </Field>
          <Field label="Facility" required error={errors.facility}>
            <Input value={facility} onChange={(e) => setFacility(e.target.value)} />
          </Field>
          <Field
            label="Region code"
            required
            error={errors.region}
            hint="Regional recall views group dispense records by this code."
          >
            <Input
              inputMode="numeric"
              value={region}
              onChange={(e) => setRegion(e.target.value.trim())}
            />
          </Field>
          {command.isError && (
            <Callout tone="danger" title="The organization wasn’t approved">
              {errorMessage(command.error)}
            </Callout>
          )}
        </form>
      </SheetContent>
    </Sheet>
  );
}
