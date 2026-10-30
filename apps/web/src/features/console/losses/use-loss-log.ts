import { useSession } from "@/lib/api/queries";
import { useDraftList } from "@/lib/draft-list";
import type { LossEntry } from "./categories";

/**
 * Itemized entries this user recorded. Workspace snapshots report only each lot's running total,
 * so the detail of an entry is kept in the user's sealed draft store as it commits.
 */
export function useLossLog() {
  const { data: session } = useSession();
  return useDraftList<LossEntry>(session?.user ? `losses_${session.user.id}` : undefined);
}
