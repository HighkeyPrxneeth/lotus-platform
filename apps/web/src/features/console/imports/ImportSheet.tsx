/**
 * The safety authority's "Import source notices" sheet: paste or load openFDA enforcement JSON
 * (official recall notices), or a built-in sample, and import it to be matched to lots.
 */
import { useState } from "react";
import { Button, Callout, Field, Input, Sheet, SheetContent, Textarea, toast } from "@/design";
import { errorMessage } from "@/lib/api/client";
import { useImportEvents } from "@/lib/api/queries";
import { parseNotices } from "@/lib/console/notices";

/** A hint of the expected shape: a list of openFDA enforcement records. */
const PLACEHOLDER = '[{ "recall_number": "…", "product_ndc": ["…"], "code_info": "Lot …" }]';

export function ImportSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string>();
  const importEvents = useImportEvents();

  const loadFile = async (file: File | undefined) => {
    if (!file) return;
    setText(await file.text());
    setError(undefined);
  };

  // Loaded on demand, so the sample file isn't part of the page's main bundle.
  const loadSample = async () => {
    const sample = await import("@/data/fda-replay.json");
    setText(JSON.stringify(sample.events, null, 2));
    setError(undefined);
  };

  const submit = () => {
    const parsed = parseNotices(text);
    if ("error" in parsed) {
      setError(parsed.error);
      return;
    }
    importEvents.mutate(parsed.events, {
      onSuccess: () => {
        toast.success(`${parsed.events.length} source notices imported`, {
          description: "No recall was issued. Review the lot matches.",
        });
        setText("");
        onOpenChange(false);
      },
    });
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        title="Import source notices"
        description="Each record is stored unchanged, with its digest. Up to 100 at a time."
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button loading={importEvents.isPending} onClick={submit}>
              Import and match lots
            </Button>
          </div>
        }
      >
        <div className="grid gap-4 p-4">
          <Field label="Saved file" hint="openFDA enforcement JSON.">
            <Input
              type="file"
              accept="application/json,.json"
              className="py-1.5"
              onChange={(event) => loadFile(event.target.files?.[0])}
            />
          </Field>
          <Field
            label="Source records"
            required
            error={error}
            aside={
              <button
                type="button"
                onClick={loadSample}
                className="font-medium text-accent-text hover:underline"
              >
                Load sample notices
              </button>
            }
            hint="Sample notices are illustrative and not real FDA data."
          >
            <Textarea
              rows={14}
              spellCheck={false}
              className="font-mono text-[12.5px]"
              placeholder={PLACEHOLDER}
              value={text}
              onChange={(event) => {
                setText(event.target.value);
                setError(undefined);
              }}
            />
          </Field>
          {importEvents.isError && (
            <Callout tone="danger" title="The notices weren’t imported">
              {errorMessage(importEvents.error)}
            </Callout>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
