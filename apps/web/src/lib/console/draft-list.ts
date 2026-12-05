// A React hook for a list saved in the signed-in person's private draft store on the server, such
// as the counter's batch queue or the documents index.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getDraft, saveDraft } from "@/lib/api/endpoints";
import { queryKeys } from "@/lib/api/queries";

/** How the list is stored in the draft. */
interface DraftList<Item> {
  items: Item[];
}

/**
 * A list kept in the per-user draft store, which is sealed at rest on the server. Writes read the
 * latest copy first so two tabs appending at once don't drop each other's entries.
 */
export function useDraftList<Item>(id: string | undefined, limit = 300) {
  const client = useQueryClient();
  const key = queryKeys.draft(id ?? "");
  const query = useQuery({
    queryKey: key,
    queryFn: async () => (await getDraft<DraftList<Item>>(id!)).draft?.items ?? [],
    enabled: Boolean(id),
  });

  /** Replaces the whole list, then updates the cached copy so the screen shows it at once. */
  const write = async (items: Item[]) => {
    await saveDraft(id!, { items });
    client.setQueryData(key, items);
  };

  return {
    items: query.data ?? [],
    isPending: query.isPending,
    error: query.error,
    write,
    /** Newest first, for logs. Keeps at most `limit` items, dropping the oldest. */
    append: async (item: Item) => {
      const latest = (await getDraft<DraftList<Item>>(id!)).draft?.items ?? [];
      await write([item, ...latest].slice(0, limit));
    },
    /** Oldest first, for queues whose order matters. */
    enqueue: async (item: Item) => {
      const latest = (await getDraft<DraftList<Item>>(id!)).draft?.items ?? [];
      await write([...latest, item]);
    },
  };
}
