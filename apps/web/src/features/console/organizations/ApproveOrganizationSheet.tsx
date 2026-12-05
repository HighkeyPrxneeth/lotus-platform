/**
 * The "Approve an organization" side sheet for the network operator. Approving records the
 * organization on the ledger with its type (which decides what its staff can do), facility and
 * region code.
 */
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { Button, Callout, Field, Input, Select, Sheet, SheetContent, toast } from "@/design";
import { errorMessage } from "@/lib/api/client";
import { useCommand } from "@/lib/api/queries";
import { ROLES, type Organization } from "@/lib/api/types";
import { roleName } from "@/lib/roles";

/** Every role except operator, which belongs to the people running the network itself. */
const ORGANIZATION_TYPES = ROLES.filter((role) => role !== "operator");
/** The largest region code this form accepts. */
const MAX_REGION = 65_535;

interface ApproveFields {
  name: string;
  type: string;
  facility: string;
  region: string;
}

type ApproveErrors = Partial<Record<keyof ApproveFields, string>>;

function approveErrors(fields: ApproveFields): ApproveErrors {
  const errors: ApproveErrors = {};
  if (!fields.name.trim()) errors.name = "Enter the organization’s name.";
  if (!fields.type) errors.type = "Choose what kind of organization this is.";
  if (!fields.facility.trim()) errors.facility = "Enter a facility name.";
  const regionCode = Number(fields.region);
  const validRegion =
    fields.region !== "" &&
    Number.isInteger(regionCode) &&
    regionCode >= 0 &&
    regionCode <= MAX_REGION;
  if (!validRegion) errors.region = `Enter a whole number from 0 to ${MAX_REGION}.`;
  return errors;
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
  const [errors, setErrors] = useState<ApproveErrors>({});

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const nextErrors = approveErrors({ name, type, facility, region });
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;
    const regionCode = Number(region);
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
          // Facility and region keep their values, ready for the next organization.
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
            <Input
              value={name}
              onChange={(event) => setName(event.target.value)}
              autoComplete="off"
            />
          </Field>
          <Field label="Type" required error={errors.type} hint="This can’t be changed later.">
            <Select
              value={type}
              onValueChange={setType}
              placeholder="Choose a type"
              options={ORGANIZATION_TYPES.map((value) => ({ value, label: roleName(value) }))}
            />
          </Field>
          <Field label="Facility" required error={errors.facility}>
            <Input value={facility} onChange={(event) => setFacility(event.target.value)} />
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
              onChange={(event) => setRegion(event.target.value.trim())}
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
