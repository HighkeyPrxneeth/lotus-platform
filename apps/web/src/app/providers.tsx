// The providers every page sits inside: theme, the shared server-data cache, tooltips and toasts.
// main.tsx wraps the router in AppProviders; tests wrap single screens in it too.
import { QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Toaster, TooltipProvider, ThemeProvider } from "@/design";
import { isApiError } from "@/lib/api/client";
import { dropStaffCaches, queryKeys } from "@/lib/api/queries";
import type { Session } from "@/lib/api/types";

/**
 * Creates the TanStack Query client: the library's in-memory cache of server data, which every
 * data hook in lib/api/queries.ts reads from and refreshes.
 */
export function createQueryClient() {
  const client: QueryClient = new QueryClient({
    queryCache: new QueryCache({
      onError: (error, failedQuery) => {
        // An expired staff session surfaces on whichever query runs first. Clearing the user lets
        // the console redirect to sign-in instead of showing a broken page, and the session's
        // cached answers go with it.
        if (isApiError(error) && error.code === "SIGN_IN_REQUIRED") {
          client.setQueryData<Session>(queryKeys.session, (current) =>
            current ? { ...current, user: null, csrf: null } : current,
          );
          dropStaffCaches(client, failedQuery);
        }
      },
    }),
    defaultOptions: {
      queries: {
        // Retry twice for network hiccups and server errors. A 4xx answer (bad input, not signed
        // in, not allowed) will not change on a retry, so it fails at once.
        retry: (failures, error) =>
          failures < 2 && !(isApiError(error) && error.status >= 400 && error.status < 500),
        refetchOnWindowFocus: true,
      },
    },
  });
  return client;
}

export function AppProviders({ client, children }: { client: QueryClient; children: ReactNode }) {
  return (
    <ThemeProvider>
      <QueryClientProvider client={client}>
        <TooltipProvider delayDuration={250} skipDelayDuration={150}>
          {children}
          <Toaster />
        </TooltipProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
