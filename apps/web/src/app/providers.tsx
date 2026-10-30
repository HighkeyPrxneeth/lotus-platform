import { QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Toaster, TooltipProvider, ThemeProvider } from "@/design";
import { isApiError } from "@/lib/api/client";
import { queryKeys } from "@/lib/api/queries";
import type { Session } from "@/lib/api/types";

export function createQueryClient() {
  const client: QueryClient = new QueryClient({
    queryCache: new QueryCache({
      onError: (error) => {
        // An expired staff session surfaces on whichever query runs first; clearing the user
        // lets the console redirect to sign-in instead of showing a broken page.
        if (isApiError(error) && error.code === "SIGN_IN_REQUIRED")
          client.setQueryData<Session>(queryKeys.session, (current) =>
            current ? { ...current, user: null, csrf: null } : current,
          );
      },
    }),
    defaultOptions: {
      queries: {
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
