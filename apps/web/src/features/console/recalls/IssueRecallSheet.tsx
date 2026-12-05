/**
 * The "Issue a recall" side sheet for the safety authority. It collects the exact lot, class,
 * basis, reason and patient instructions (optionally with a supporting notice), then asks for
 * confirmation, because a recall can't be changed once it is on the ledger.
 */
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

/** Longest reason or patient instructions the form accepts, in characters. */
const MAX_TEXT = 2000;

/**
 * "manual" is the authority's own decision; "signal" means anonymous reports crossed the threshold.
 */
type RecallBasis = "manual" | "signal";

/** Starting values when another screen opens the sheet, for example from an imported notice. */
export interface RecallDraft {
  lotId?: string;
  classification?: RecallClass;
  reason?: string;
  basis?: RecallBasis;
  notice?: ImportItem;
}

interface RecallErrors {
  lot?: string;
  classification?: string;
  reason?: string;
  instructions?: string;
  file?: string;
}

function recallErrors(fields: {
  lot: Lot | undefined;
  classification: RecallClass | undefined;
  reason: string;
  instructions: string;
  file: File | null;
}): RecallErrors {
  const errors: RecallErrors = {};
  if (!fields.lot) errors.lot = "Choose the exact lot.";
  if (!fields.classification) errors.classification = "Choose Class I, II or III.";
  if (!fields.reason.trim()) errors.reason = "State the reason for the recall.";
  if (!fields.instructions.trim()) errors.instructions = "Tell patients what to do.";
  if (fields.file && fields.file.size > MAX_DOCUMENT_BYTES)
    errors.file = "Choose a document under 5 MB.";
  return errors;
}

/**
 * The recall's supporting file for an imported notice: the exact source record as JSON, so its
 * digest matches the digest recorded when the notice was imported.
 */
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
  const [basis, setBasis] = useState<RecallBasis>(draft.basis ?? "manual");
  const [reason, setReason] = useState(draft.reason ?? "");
  const [instructions, setInstructions] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [errors, setErrors] = useState<RecallErrors>({});
  const [confirming, setConfirming] = useState(false);
  const upload = useUploadDocument();
  const command = useCommand<{ recall: Recall }>();
  // A committed upload is kept, so retrying a failed recall doesn't register the document twice.
  const uploadedDocumentId = useRef<string | null>(null);

  // A lot can be recalled only once.
  const recallableLots = useMemo(() => lots.filter((lot) => !lot.recallId), [lots]);
  const lot = recallableLots.find((candidate) => candidate.id === lotId);

  // Submitting the form only validates it and opens the confirmation dialog.
  const review = (event: FormEvent) => {
    event.preventDefault();
    const nextErrors = recallErrors({ lot, classification, reason, instructions, file });
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length === 0) setConfirming(true);
  };

  const attachment = draft.notice ? noticeFile(draft.notice) : file;

  // Stores the attachment (once), then commits the recall that points at it.
  const issue = async () => {
    try {
      if (attachment && !uploadedDocumentId.current)
        uploadedDocumentId.current = (await upload.mutateAsync({ file: attachment })).id;
      const { result } = await command.mutateAsync({
        name: "recall",
        payload: {
          lotId,
          classification,
          reason: reason.trim(),
          instructions: instructions.trim(),
          fromSignal: basis === "signal",
          ...(uploadedDocumentId.current ? { documentId: uploadedDocumentId.current } : {}),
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

  const issueError = upload.error ?? command.error;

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
          {draft.notice && <NoticeDraftCallout notice={draft.notice} />}
          <LotField
            recallableLots={recallableLots}
            lot={lot}
            value={lotId}
            onChange={setLotId}
            error={errors.lot}
          />
          <ClassPicker
            value={classification}
            onChange={setClassification}
            error={errors.classification}
          />
          <BasisField lot={lot} value={basis} onChange={setBasis} />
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
              onChange={(event) => setReason(event.target.value)}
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
              onChange={(event) => setInstructions(event.target.value)}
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
                onChange={(event) => {
                  // A different file needs uploading again.
                  uploadedDocumentId.current = null;
                  setFile(event.target.files?.[0] ?? null);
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
          error={issueError ? errorMessage(issueError) : null}
          onConfirm={issue}
        />
      )}
    </Sheet>
  );
}

/** Shown when the draft came from an imported notice, with the digest of the attached record. */
function NoticeDraftCallout({ notice }: { notice: ImportItem }) {
  return (
    <Callout
      tone="info"
      icon={<FileJson2 aria-hidden />}
      title={`Drafted from ${noticeTitle(notice.source)}`}
    >
      The source record is attached unchanged. Check every field before you continue.
      <div className="mt-1">
        <Hash value={notice.sourceDigest} label="Source digest" />
      </div>
    </Callout>
  );
}

function LotField({
  recallableLots,
  lot,
  value,
  onChange,
  error,
}: {
  recallableLots: Lot[];
  /** The chosen lot, if any. */
  lot: Lot | undefined;
  value: string;
  onChange: (lotId: string) => void;
  error: string | undefined;
}) {
  return (
    <Field
      label="Exact lot"
      required
      error={error}
      hint={
        lot
          ? `${formatQuantity(lot.dispenseRecords)} dispense records from ${lot.manufacturer}`
          : undefined
      }
    >
      <Select
        value={value}
        onValueChange={onChange}
        placeholder={recallableLots.length ? "Choose a lot" : "No lots can be recalled"}
        disabled={recallableLots.length === 0}
        options={recallableLots.map((option) => ({
          value: option.id,
          label: `${option.name} · lot ${option.lotNumber}`,
          description: option.manufacturer,
        }))}
      />
    </Field>
  );
}

/** "Patient safety signal" is offered only for a lot whose reports crossed the threshold. */
function BasisField({
  lot,
  value,
  onChange,
}: {
  lot: Lot | undefined;
  value: RecallBasis;
  onChange: (basis: RecallBasis) => void;
}) {
  return (
    <Field
      label="Basis"
      hint={
        lot?.safetySignal === false
          ? "This lot hasn’t crossed the safety signal threshold."
          : undefined
      }
    >
      <Select
        value={value}
        onValueChange={(next) => onChange(next as RecallBasis)}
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
  );
}
