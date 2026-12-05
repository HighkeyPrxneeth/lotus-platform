/**
 * The side sheet for one imported recall notice (safety authority). It lists the exact lots the
 * notice matched, each with a link to draft a recall, or explains why nothing matched, and shows
 * the source record unchanged.
 */
import { ShieldPlus } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { Button, Callout, Hash, Sheet, SheetContent, StatusPill } from "@/design";
import type { ImportItem, Lot } from "@/lib/api/types";
import { noticeCodes, noticeTitle, unresolvedReason } from "@/lib/console/notices";

/** One field quoted from the source notice. */
function Quoted({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-sm font-medium text-fg-muted">{label}</dt>
      <dd className="mt-0.5 break-words text-fg">{children}</dd>
    </div>
  );
}

/**
 * A lot the notice names exactly. Drafting a recall opens the recall form prefilled through the
 * URL; `noticeDigest` tells that form which notice the recall comes from.
 */
function LotCandidate({ lot, noticeDigest }: { lot: Lot; noticeDigest: string }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border p-3">
      <div className="min-w-0">
        <div className="truncate font-medium text-fg">{lot.name}</div>
        <div className="truncate text-sm text-fg-subtle">
          Lot {lot.lotNumber} · {lot.manufacturer}
        </div>
      </div>
      {lot.recallId ? (
        <Button asChild size="sm" variant="ghost">
          <Link to={`/console/recalls?id=${encodeURIComponent(lot.recallId)}`}>
            Already recalled
          </Link>
        </Button>
      ) : (
        <Button asChild size="sm" leadingIcon={<ShieldPlus aria-hidden />}>
          <Link
            to={`/console/recalls?issue=1&notice=${noticeDigest}&lot=${encodeURIComponent(lot.id)}`}
          >
            Draft a recall
          </Link>
        </Button>
      )}
    </li>
  );
}

export function NoticeSheet({
  item,
  lots,
  onClose,
}: {
  item: ImportItem | null;
  lots: Lot[];
  onClose: () => void;
}) {
  const source = item?.source;
  const candidates = lots.filter((lot) => item?.lotIds.includes(lot.id));
  return (
    <Sheet open={Boolean(item)} onOpenChange={(open) => !open && onClose()}>
      {item && source && (
        <SheetContent
          title={noticeTitle(source)}
          description={source.product_description ?? undefined}
        >
          <div className="grid gap-5 p-4">
            {item.status === "unresolved" ? (
              <Callout tone="warning" title="Unresolved">
                {unresolvedReason(source, lots)} Nothing was mapped automatically, and no recall can
                be drafted from this notice.
              </Callout>
            ) : (
              <section>
                <div className="mb-2 flex items-center gap-2">
                  <h3 className="text-sm font-medium text-fg">Exact lot candidates</h3>
                  <StatusPill tone="success">{candidates.length}</StatusPill>
                </div>
                <ul className="grid gap-2">
                  {candidates.map((lot) => (
                    <LotCandidate key={lot.id} lot={lot} noticeDigest={item.sourceDigest} />
                  ))}
                </ul>
                <p className="mt-2 text-sm text-fg-muted">
                  Drafting opens the recall form. Nothing is issued until you confirm it.
                </p>
              </section>
            )}
            <dl className="grid gap-3">
              <Quoted label="Source class">{source.classification ?? "Not given"}</Quoted>
              <Quoted label="Reason">{source.reason_for_recall ?? "Not given"}</Quoted>
              <Quoted label="Lot information">{source.code_info ?? "Not given"}</Quoted>
              <Quoted label="Product codes">{noticeCodes(source).join(", ") || "Not given"}</Quoted>
              <Quoted label="Source digest">
                <Hash value={item.sourceDigest} label="Source digest" />
              </Quoted>
            </dl>
            <details className="rounded-md border border-border">
              <summary className="cursor-pointer px-3 py-2 text-sm font-medium text-fg">
                Source record, unchanged
              </summary>
              <pre className="max-h-80 overflow-auto border-t border-border p-3 font-mono text-[12px] leading-relaxed whitespace-pre-wrap break-words text-fg-muted">
                {JSON.stringify(source, null, 2)}
              </pre>
            </details>
          </div>
        </SheetContent>
      )}
    </Sheet>
  );
}
