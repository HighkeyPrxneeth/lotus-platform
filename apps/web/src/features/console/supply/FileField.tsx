/**
 * A form field for attaching one document (up to 5 MB). Once a file is chosen it shows the file's
 * SHA-256 digest, computed in the browser, so the user can see the fingerprint that will be
 * recorded.
 */
import { Check, FileUp, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Field, Hash, IconButton, useFieldControl } from "@/design";
import { MAX_DOCUMENT_BYTES } from "@/lib/api/endpoints";
import { sha256Hex } from "@/lib/encoding";

interface FileFieldProps {
  label: string;
  hint?: string;
  file: File | null;
  onChange: (file: File | null) => void;
  accept?: string;
}

/** The "Choose a file" box, with the real file input hidden inside it. */
function Picker({ onChange, accept }: Pick<FileFieldProps, "onChange" | "accept">) {
  const field = useFieldControl();
  return (
    <label className="flex cursor-pointer items-center gap-3 rounded-md border border-dashed border-border-strong bg-surface-2/40 px-3 py-2.5 transition-colors duration-150 hover:bg-surface-2 focus-within:outline-2 focus-within:outline-ring">
      <FileUp className="size-4 shrink-0 text-fg-subtle" aria-hidden />
      <span className="min-w-0 text-base">
        <span className="font-medium text-fg">Choose a file</span>
        <span className="text-fg-subtle"> · up to 5 MB</span>
      </span>
      <input
        id={field?.id}
        type="file"
        accept={accept}
        aria-describedby={field?.describedBy}
        className="sr-only"
        onChange={(event) => {
          onChange(event.target.files?.[0] ?? null);
          // Cleared so choosing the same file again still counts as a change.
          event.target.value = "";
        }}
      />
    </label>
  );
}

/** File choice with the SHA-256 computed on this device before anything is uploaded. */
export function FileField({ label, hint, file, onChange, accept }: FileFieldProps) {
  const [digest, setDigest] = useState<string | null>(null);
  const tooLarge = Boolean(file && file.size > MAX_DOCUMENT_BYTES);

  useEffect(() => {
    setDigest(null);
    if (!file) return;
    // If another file is chosen before hashing finishes, this result is dropped.
    let stillCurrent = true;
    file
      .arrayBuffer()
      .then(sha256Hex)
      .then((value) => {
        if (stillCurrent) setDigest(value);
      });
    return () => {
      stillCurrent = false;
    };
  }, [file]);

  return (
    <Field label={label} hint={hint} error={tooLarge ? "Choose a document under 5 MB." : undefined}>
      {file ? (
        <div className="flex items-center gap-3 rounded-md border border-border bg-surface-2/40 px-3 py-2">
          <Check className="size-4 shrink-0 text-success" aria-hidden />
          <div className="min-w-0 flex-1">
            <div className="truncate text-base font-medium text-fg">{file.name}</div>
            <div className="flex min-w-0 items-center gap-1.5 text-sm text-fg-subtle">
              SHA-256
              {digest ? <Hash value={digest} label="SHA-256 digest" /> : "computing…"}
            </div>
          </div>
          <IconButton
            label="Remove file"
            size="sm"
            icon={<X aria-hidden />}
            onClick={() => onChange(null)}
          />
        </div>
      ) : (
        <Picker onChange={onChange} accept={accept} />
      )}
    </Field>
  );
}
