// The "Store a document" side sheet on the Documents screen (manufacturer, distributor, pharmacy).
// The file is encrypted at rest on the server; the ledger records only its name, its SHA-256
// digest and who may read it, never the file itself.
import { FileUp } from "lucide-react";
import { useId, useState, type FormEvent } from "react";
import { Button, Callout, Field, Select, Sheet, SheetClose, SheetContent, toast } from "@/design";
import { errorMessage } from "@/lib/api/client";
import { useAttachment } from "@/lib/console/use-documents";
import { FileField } from "../supply/FileField";

const accessOptions = [
  { value: "public", label: "Public", description: "Anyone verifying a pack can download it" },
  {
    value: "private",
    label: "Organization only",
    description: "Your organization, regulators and auditors",
  },
];

function UploadForm({ onClose }: { onClose: () => void }) {
  const formId = useId();
  const [file, setFile] = useState<File | null>(null);
  const [visibility, setVisibility] = useState("private");
  // True after submitting with no file chosen, to show "Choose a file first."
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const attach = useAttachment(visibility === "public");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!file) return setMissing(true);
    setBusy(true);
    setFailure(null);
    try {
      await attach(file);
      toast.success("Document stored", { description: "Its digest is on the ledger." });
      onClose();
    } catch (error) {
      setFailure(error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-full flex-col justify-between">
      <form id={formId} onSubmit={submit} className="grid gap-4 p-4" noValidate>
        <FileField
          label="Document"
          hint="Bytes are encrypted at rest. Only the digest goes on the ledger."
          file={file}
          onChange={(next) => {
            setFile(next);
            setMissing(false);
          }}
        />
        {missing && <Callout tone="danger">Choose a file first.</Callout>}
        <Field label="Access" required>
          <Select options={accessOptions} value={visibility} onValueChange={setVisibility} />
        </Field>
        {Boolean(failure) && <Callout tone="danger">{errorMessage(failure)}</Callout>}
      </form>
      <div className="flex justify-end gap-2 border-t border-border px-4 py-3">
        <SheetClose asChild>
          <Button variant="ghost">Cancel</Button>
        </SheetClose>
        <Button type="submit" form={formId} loading={busy} leadingIcon={<FileUp aria-hidden />}>
          {busy ? "Storing…" : "Store document"}
        </Button>
      </div>
    </div>
  );
}

export function UploadSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        title="Store a document"
        description="Anchors the file’s SHA-256 digest on the ledger."
      >
        <UploadForm onClose={() => onOpenChange(false)} />
      </SheetContent>
    </Sheet>
  );
}
