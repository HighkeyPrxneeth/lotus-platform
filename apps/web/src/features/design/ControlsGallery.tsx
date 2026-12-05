// The "Controls" section of the design gallery: buttons, form fields, checkboxes, switches and
// keyboard keys, one specimen each.
import { Download, Mail, Plus, RefreshCw, Search, Trash2 } from "lucide-react";
import {
  Button,
  Checkbox,
  Field,
  IconButton,
  Input,
  Kbd,
  PasswordInput,
  Select,
  Switch,
  Textarea,
  ThemeSegmented,
  ThemeToggle,
} from "@/design";
import { ExampleRow, GroupTitle, Specimen } from "./Specimen";

export function ControlsGallery() {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-8">
      <GroupTitle id="controls">Controls</GroupTitle>
      <ButtonSpecimen />
      <IconButtonSpecimen />
      <FormFieldSpecimen />
      <CheckboxSwitchSpecimen />
      <KbdSpecimen />
    </div>
  );
}

function ButtonSpecimen() {
  return (
    <Specimen
      name="Button"
      file="Button.tsx"
      note="One primary action per view. Loading keeps the label so the width doesn’t jump."
    >
      <div className="grid gap-4">
        <ExampleRow>
          <Button>Register lot</Button>
          <Button variant="secondary">Cancel</Button>
          <Button variant="ghost">Skip</Button>
          <Button variant="danger" leadingIcon={<Trash2 aria-hidden />}>
            Revoke access
          </Button>
        </ExampleRow>
        <ExampleRow>
          <Button size="sm" leadingIcon={<Plus aria-hidden />}>
            Small
          </Button>
          <Button size="md">Medium</Button>
          <Button size="lg" trailingIcon={<Download aria-hidden />}>
            Large
          </Button>
          <Button loading>Committing</Button>
          <Button disabled variant="secondary">
            Disabled
          </Button>
        </ExampleRow>
      </div>
    </Specimen>
  );
}

function IconButtonSpecimen() {
  return (
    <Specimen
      name="IconButton"
      file="IconButton.tsx"
      note="Always labelled; the label doubles as the tooltip."
    >
      <ExampleRow>
        <IconButton label="Refresh" icon={<RefreshCw aria-hidden />} />
        <IconButton label="Search" variant="secondary" icon={<Search aria-hidden />} />
        <IconButton label="Refreshing" loading icon={<RefreshCw aria-hidden />} />
        <ThemeToggle />
        <ThemeSegmented />
      </ExampleRow>
    </Specimen>
  );
}

function FormFieldSpecimen() {
  return (
    <Specimen
      name="Field · Input · Textarea · Select"
      file="Field.tsx"
      note="Field wires the label, hint and error to its control."
    >
      <div className="grid gap-5 md:grid-cols-2">
        <Field label="Email" hint="We’ll send the invitation here.">
          <Input type="email" placeholder="name@pharmacy.org" leadingIcon={<Mail aria-hidden />} />
        </Field>
        <Field
          label="Lot number"
          error="This manufacturer already registered that product and lot."
        >
          <Input mono defaultValue="A24117" />
        </Field>
        <Field label="Password">
          <PasswordInput defaultValue="correct horse battery" />
        </Field>
        <Field label="Organization type">
          <Select
            placeholder="Choose a type"
            options={[
              { value: "manufacturer", label: "Manufacturer" },
              { value: "distributor", label: "Distributor" },
              { value: "pharmacy", label: "Pharmacy" },
            ]}
          />
        </Field>
        <Field label="Recall reason" className="md:col-span-2">
          <Textarea placeholder="Describe the defect and its scope" rows={3} />
        </Field>
        <Field label="Read-only">
          <Input readOnly value="operator@lotus.local" />
        </Field>
        <Field label="Disabled">
          <Input disabled value="Not editable" />
        </Field>
      </div>
    </Specimen>
  );
}

function CheckboxSwitchSpecimen() {
  return (
    <Specimen name="Checkbox · Switch" file="Checkbox.tsx, Switch.tsx">
      <div className="grid gap-5 md:grid-cols-2">
        <div className="grid gap-3">
          <Checkbox
            label="Public certificate"
            description="Anyone verifying the lot can download it."
            defaultChecked
          />
          <Checkbox label="Return to manufacturer" />
          <Checkbox label="Indeterminate" checked="indeterminate" />
        </div>
        <div className="grid gap-4">
          <Switch
            label="Recall notifications"
            description="Alert me when a medicine I received is recalled."
            defaultChecked
          />
          <Switch label="Compact tables" />
        </div>
      </div>
    </Specimen>
  );
}

function KbdSpecimen() {
  return (
    <Specimen name="Kbd" file="Kbd.tsx">
      <ExampleRow>
        <span className="flex gap-1">
          <Kbd>⌘</Kbd>
          <Kbd>K</Kbd>
        </span>
        <span className="text-base text-fg-muted">opens the command palette</span>
      </ExampleRow>
    </Specimen>
  );
}
