// The "Overlays" section of the design gallery: dialogs, sheets, dropdown menus, tooltips and
// toasts, each opened from a button.
import { Copy, LogOut, Pencil, Settings, Trash2 } from "lucide-react";
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogTrigger,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Field,
  Input,
  Sheet,
  SheetContent,
  SheetTrigger,
  Tooltip,
  toast,
} from "@/design";
import { ExampleRow, GroupTitle, Specimen } from "./Specimen";

export function OverlaysGallery() {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-8">
      <GroupTitle id="overlays">Overlays</GroupTitle>
      <DialogSpecimen />
      <SheetSpecimen />
      <DropdownMenuSpecimen />
      <TooltipToastSpecimen />
    </div>
  );
}

function DialogSpecimen() {
  return (
    <Specimen
      name="Dialog"
      file="Dialog.tsx"
      note="Focused decisions. Escape and the close button both dismiss."
    >
      <Dialog>
        <DialogTrigger asChild>
          <Button variant="secondary">Open dialog</Button>
        </DialogTrigger>
        <DialogContent
          title="Issue a recall"
          description="Recalls are immutable. Dispensing this lot stops as soon as the ledger commits."
          footer={
            <>
              <DialogClose asChild>
                <Button variant="ghost">Cancel</Button>
              </DialogClose>
              <Button variant="danger">Issue recall</Button>
            </>
          }
        >
          <Field label="Patient instructions">
            <Input placeholder="Return unused capsules to your pharmacy" />
          </Field>
        </DialogContent>
      </Dialog>
    </Specimen>
  );
}

function SheetSpecimen() {
  return (
    <Specimen
      name="Sheet"
      file="Sheet.tsx"
      note="Side panels for detail and activity; slides up from the bottom on phones."
    >
      <ExampleRow>
        <Sheet>
          <SheetTrigger asChild>
            <Button variant="secondary">Right sheet</Button>
          </SheetTrigger>
          <SheetContent title="Shipment details" description="Two-sided custody record">
            <p className="p-4 text-base text-fg-muted">
              Sheet content scrolls independently of the page.
            </p>
          </SheetContent>
        </Sheet>
        <Sheet>
          <SheetTrigger asChild>
            <Button variant="secondary">Bottom sheet</Button>
          </SheetTrigger>
          <SheetContent title="Choose a pharmacy" side="bottom">
            <p className="p-4 text-base text-fg-muted">Bottom sheets suit phone-first flows.</p>
          </SheetContent>
        </Sheet>
      </ExampleRow>
    </Specimen>
  );
}

function DropdownMenuSpecimen() {
  return (
    <Specimen name="DropdownMenu" file="DropdownMenu.tsx">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="secondary">Actions</Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          <DropdownMenuLabel>Lot A24117</DropdownMenuLabel>
          <DropdownMenuItem icon={<Pencil />}>Edit details</DropdownMenuItem>
          <DropdownMenuItem icon={<Copy />} shortcut="⌘C">
            Copy lot id
          </DropdownMenuItem>
          <DropdownMenuItem icon={<Settings />}>Settings</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem icon={<Trash2 />} danger>
            Quarantine stock
          </DropdownMenuItem>
          <DropdownMenuItem icon={<LogOut />}>Sign out</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </Specimen>
  );
}

function TooltipToastSpecimen() {
  return (
    <Specimen
      name="Tooltip · Toast"
      file="Tooltip.tsx, Toast.tsx"
      note="Toasts confirm only what the ledger has committed."
    >
      <ExampleRow>
        <Tooltip content="Supplementary detail on hover and focus">
          <Button variant="secondary">Hover me</Button>
        </Tooltip>
        <Button
          variant="secondary"
          onClick={() =>
            toast.success("Shipment accepted", { description: "Committed in block 1,285." })
          }
        >
          Success toast
        </Button>
        <Button
          variant="secondary"
          onClick={() =>
            toast.error("Couldn’t record the shipment", {
              description: "This lot has been recalled. Dispensing is blocked.",
            })
          }
        >
          Error toast
        </Button>
        <Button
          variant="secondary"
          // A promise that settles after 1.5 seconds stands in for a real ledger write.
          onClick={() =>
            toast.promise(new Promise((resolve) => setTimeout(resolve, 1500)), {
              loading: "Waiting for the ledger to commit…",
              success: "Lot registered",
              error: "Not committed",
            })
          }
        >
          Pending toast
        </Button>
      </ExampleRow>
    </Specimen>
  );
}
