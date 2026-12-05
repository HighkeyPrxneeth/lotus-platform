/**
 * "Recalls" for the safety authority (regulator): the list of issued recalls, one recall's detail
 * page (?id=), and the "Issue a recall" sheet. Other screens can open the sheet with a prefilled
 * draft through the URL.
 */
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { useImports, useWorkspace } from "@/lib/api/queries";
import { noticeClass, latestNotices } from "@/lib/console/notices";
import { IssueRecallSheet, type RecallDraft } from "./IssueRecallSheet";
import { RecallDetail } from "./RecallDetail";
import { RecallList } from "./RecallList";

/**
 * URL parameters that open a prefilled draft: ?issue=1 opens the sheet, ?lot= picks the lot,
 * ?basis=signal marks it as based on a safety signal, ?notice= names an imported notice by digest.
 */
const DRAFT_PARAMS = ["issue", "lot", "basis", "notice"];

export default function RecallsSection() {
  const [params, setParams] = useSearchParams();
  const workspace = useWorkspace();
  const imports = useImports();
  const [issuing, setIssuing] = useState(false);
  // The sheet's key: raised for every new draft so the form starts fresh with that draft's values.
  const [draftVersion, setDraftVersion] = useState(0);

  const recallId = params.get("id");
  const wantsDraft = params.get("issue") === "1";
  const noticeDigest = params.get("notice");
  const notice = useMemo(
    () => latestNotices(imports.data ?? []).find((item) => item.sourceDigest === noticeDigest),
    [imports.data, noticeDigest],
  );
  const [draft, setDraft] = useState<RecallDraft>({});

  // Other sections link here with a prefilled draft; the URL is then cleaned so a reload or the
  // back button can't reopen a form the regulator already dealt with.
  // A draft that names a notice waits until the imported notices have loaded.
  const draftReady = wantsDraft && (!noticeDigest || !imports.isPending);
  useEffect(() => {
    if (!draftReady) return;
    setDraft({
      lotId: params.get("lot") ?? undefined,
      basis: params.get("basis") === "signal" ? "signal" : "manual",
      classification: notice && noticeClass(notice.source),
      reason: notice?.source.reason_for_recall,
      notice,
    });
    setDraftVersion((version) => version + 1);
    setIssuing(true);
    setParams(
      (current) => {
        for (const key of DRAFT_PARAMS) current.delete(key);
        return current;
      },
      { replace: true },
    );
  }, [draftReady, notice, params, setParams]);

  const startIssue = () => {
    setDraft({});
    setDraftVersion((version) => version + 1);
    setIssuing(true);
  };

  return (
    <>
      {recallId ? (
        <RecallDetail recallId={recallId} onBack={() => setParams({})} />
      ) : (
        <RecallList
          workspace={workspace.data}
          loading={workspace.isPending}
          onOpen={(id) => setParams({ id })}
          onIssue={startIssue}
        />
      )}
      {workspace.data && (
        <IssueRecallSheet
          key={draftVersion}
          open={issuing}
          onOpenChange={setIssuing}
          lots={workspace.data.lots}
          draft={draft}
          onIssued={(id) => {
            setIssuing(false);
            setParams({ id });
          }}
        />
      )}
    </>
  );
}
