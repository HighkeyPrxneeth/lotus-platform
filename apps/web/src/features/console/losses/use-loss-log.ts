/** The Losses screen's private log (manufacturer, distributor, pharmacy), one per staff member. */
import { useSession } from "@/lib/api/queries";
import { useDraftList } from "@/lib/console/draft-list";
import type { LossEntry } from "./categories";

/**
 * The evidence link for entries this user recorded. The ledger holds the entry and the evidence's
 * digest, so the link to the stored file is kept in the user's sealed draft store as it commits.
 */
export function useLossLog() {
  const { data: session } = useSession();
  return useDraftList<LossEntry>(session?.user ? `losses_${session.user.id}` : undefined);
}
