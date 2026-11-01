import { FileJson2 } from "lucide-react";
import { useMemo, useRef, useState, type FormEvent } from "react";
import {
  Button,
  Callout,
  Field,
  Hash,
  Input,
  Select,
  Sheet,
  SheetContent,
  Textarea,
  toast,
} from "@/design";
import { errorMessage } from "@/lib/api/client";
import { MAX_DOCUMENT_BYTES } from "@/lib/api/endpoints";
import { useCommand, useUploadDocument } from "@/lib/api/queries";
import type { ImportItem, Lot, Recall, RecallClass } from "@/lib/api/types";
import { formatQuantity } from "@/lib/format";
import { noticeTitle } from "@/lib/console/notices";
import { ClassPicker } from "./ClassPicker";
import { ConfirmRecallDialog } from "./ConfirmRecallDialog";

const MAX_TEXT = 2000;

export interface RecallDraft {
  lotId?: string;
  classification?: RecallClass;
  reason?: string;
  basis?: "manual" | "signal";
  notice?: ImportItem;
}

interface Errors {
  lot?: string;
  classification?: string;
  reason?: string;
  instructions?: string;
  file?: string;
}

/** The recall's supporting file: the exact source bytes for an imported notice, so its digest matches. */
function noticeFile(notice: ImportItem) {
  return new File([JSON.stringify(notice.source)], `${noticeTitle(notice.source)}.json`, {
    type: "application/json",
  });
}

export function IssueRecallSheet({
  open,
  onOpenChange,
  lots,
  draft,
  onIssued,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  lots: Lot[];
  draft: RecallDraft;
  onIssued: (recallId: string) => void;
}) {
  const [lotId, setLotId] = useState(draft.lotId ?? "");
  const [classification, setClassification] = useState(draft.classification);
  const [basis, setBasis] = useState<"manual" | "signal">(draft.basis ?? "manual");
  const [reason, setReason] = useState(draft.reason ?? "");
  const [instructions, setInstructions] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [confirming, setConfirming] = useState(false);
  const upload = useUploadDocument();
  const command = useCommand<{ recall: Recall }>();
  // A committed upload is kept, so retrying a failed recall doesn't register the document twice.
  const uploaded = useRef<string | null>(null);

  const eligible = useMemo(() => lots.filter((lot) => !lot.recallId), [lots]);
  const lot = eligible.find((l) => l.id === lotId);

  const review = (event: FormEvent) => {
    event.preventDefault();
    const next: Errors = {};
    if (!lot) next.lot = "Choose the exact lot.";
    if (!classification) next.classification = "Choose Class I, II or III.";
    if (!reason.trim()) next.reason = "State the reason for the recall.";
    if (!instructions.trim()) next.instructions = "Tell patients what to do.";
    if (file && file.size > MAX_DOCUMENT_BYTES) next.file = "Choose a document under 5 MB.";
    setErrors(next);
    if (Object.keys(next).length === 0) setConfirming(true);
  };

  const attachment = draft.notice ? noticeFile(draft.notice) : file;

  const issue = async () => {
    try {
      if (attachment && !uploaded.current)
        uploaded.current = (await upload.mutateAsync({ file: attachment })).id;
      const { result } = await command.mutateAsync({
        name: "recall",
        payload: {
          lotId,
          classification,
          reason: reason.trim(),
          instructions: instructions.trim(),
          fromSignal: basis === "signal",
          ...(uploaded.current ? { documentId: uploaded.current } : {}),
        },
      });
      toast.success("Recall committed to the ledger", {
        description: "Dispensing of this lot is now blocked.",
      });
      setConfirming(false);
      onIssued(result.recall.id);
    } catch {
      // Both mutations expose their error; the dialog shows it and offers a retry.
    }
  };

  const failure = upload.error ?? command.error;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        title="Issue a recall"
        description="A recall covers one exact lot and can’t be changed afterwards."
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" form="issue-recall">
              Review recall
            </Button>
          </div>
        }
      >
        <form id="issue-recall" onSubmit={review} noValidate className="grid gap-5 p-4">
          {draft.notice && (
            <Callout
              tone="info"
              icon={<FileJson2 aria-hidden />}
              title={`Drafted from ${noticeTitle(draft.notice.source)}`}
            >
              The source record is attached unchanged. Check every field before you continue.
              <div className="mt-1">
                <Hash value={draft.notice.sourceDigest} label="Source digest" />
              </div>
            </Callout>
          )}
          <Field
            label="Exact lot"
            required
            error={errors.lot}
            hint={
              lot
                ? `${formatQuantity(lot.dispenseRecords)} dispense records from ${lot.manufacturer}`
                : undefined
            }
          >
            <Select
              value={lotId}
              onValueChange={setLotId}
              placeholder={eligible.length ? "Choose a lot" : "No lots can be recalled"}
              disabled={eligible.length === 0}
              options={eligible.map((l) => ({
                value: l.id,
                label: `${l.name} · lot ${l.lotNumber}`,
                description: l.manufacturer,
              }))}
            />
          </Field>
          <ClassPicker
            value={classification}
            onChange={setClassification}
            error={errors.classification}
          />
          <Field
            label="Basis"
            hint={
              lot?.safetySignal === false
                ? "This lot hasn’t crossed the safety signal threshold."
                : undefined
            }
          >
            <Select
              value={basis}
              onValueChange={(value) => setBasis(value as "manual" | "signal")}
              options={[
                { value: "manual", label: "Authority decision" },
                {
                  value: "signal",
                  label: "Patient safety signal",
                  disabled: !lot?.safetySignal,
                },
              ]}
            />
          </Field>
          <Field
            label="Reason"
            required
            error={errors.reason}
            hint={`Stored permanently. ${reason.length} of ${MAX_TEXT} characters.`}
          >
            <Textarea
              rows={4}
              maxLength={MAX_TEXT}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </Field>
          <Field
            label="Patient instructions"
            required
            error={errors.instructions}
            hint={`Shown word for word in the patient app. ${instructions.length} of ${MAX_TEXT} characters.`}
          >
            <Textarea
              rows={4}
              maxLength={MAX_TEXT}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
            />
          </Field>
          {!draft.notice && (
            <Field
              label="Supporting notice"
              error={errors.file}
              hint="Optional. Public, with its digest on the ledger. Up to 5 MB."
            >
              <Input
                type="file"
                className="py-1.5"
                onChange={(e) => {
                  uploaded.current = null;
                  setFile(e.target.files?.[0] ?? null);
                }}
              />
            </Field>
          )}
        </form>
      </SheetContent>
      {lot && classification && (
        <ConfirmRecallDialog
          open={confirming}
          onOpenChange={setConfirming}
          lot={lot}
          classification={classification}
          attachment={attachment?.name}
          pending={upload.isPending || command.isPending}
          error={failure ? errorMessage(failure) : null}
          onConfirm={issue}
        />
      )}
    </Sheet>
  );
}
