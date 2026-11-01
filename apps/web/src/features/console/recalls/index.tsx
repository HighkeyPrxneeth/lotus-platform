import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { useImports, useWorkspace } from "@/lib/api/queries";
import { noticeClass, latestNotices } from "@/lib/console/notices";
import { IssueRecallSheet, type RecallDraft } from "./IssueRecallSheet";
import { RecallDetail } from "./RecallDetail";
import { RecallList } from "./RecallList";

const DRAFT_PARAMS = ["issue", "lot", "basis", "notice"];

export default function RecallsSection() {
  const [params, setParams] = useSearchParams();
  const workspace = useWorkspace();
  const imports = useImports();
  const [issuing, setIssuing] = useState(false);
  const [draftId, setDraftId] = useState(0);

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
    setDraftId((id) => id + 1);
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
    setDraftId((id) => id + 1);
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
          key={draftId}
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
