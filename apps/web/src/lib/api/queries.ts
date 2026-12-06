// React hooks for API data, built on TanStack Query: a library that fetches, caches and refreshes
// server data, so screens showing the same data share one request and one cached copy.
import {
  useMutation,
  useQuery,
  useQueryClient,
  type Query,
  type QueryClient,
} from "@tanstack/react-query";
import * as api from "./endpoints";
import type { AuthResult, FdaEvent, Session } from "./types";

/**
 * The cache key of each kind of data. Hooks and mutations use the same keys, so a mutation can
 * mark exactly the data it changed as out of date ("invalidate" it), which makes it reload.
 */
export const queryKeys = {
  session: ["session"] as const,
  workspace: ["workspace"] as const,
  audit: ["audit"] as const,
  invitations: ["invitations"] as const,
  integrations: ["integrations"] as const,
  imports: ["imports"] as const,
  publicFeed: ["public-feed"] as const,
  verify: (query: api.VerifyQuery) => ["verify", query] as const,
  invitation: (token: string) => ["invitation", token] as const,
  draft: (id: string) => ["draft", id] as const,
  receipt: (id: string) => ["receipt", id] as const,
  report: (id: string) => ["report", id] as const,
  ledgerStatus: ["ledger", "status"] as const,
  ledgerActivity: ["ledger", "activity"] as const,
};

/* Queries */

/** Who is signed in, the ledger mode and the CSRF token. Fresh for 30 seconds before rechecking. */
export const useSession = () =>
  useQuery({ queryKey: queryKeys.session, queryFn: api.getSession, staleTime: 30_000 });

/** Everything the signed-in organization can see: lots, stock, shipments, permits and recalls. */
export const useWorkspace = (enabled = true) =>
  useQuery({
    queryKey: queryKeys.workspace,
    queryFn: api.getWorkspace,
    enabled,
    staleTime: 10_000,
  });

/** The audit journal of ledger activity. */
export const useAudit = () => useQuery({ queryKey: queryKeys.audit, queryFn: api.getAudit });

export const useInvitations = (enabled: boolean) =>
  useQuery({
    queryKey: queryKeys.invitations,
    queryFn: async () => (await api.getInvitations()).pending,
    enabled,
  });

export const useIntegrations = () =>
  useQuery({ queryKey: queryKeys.integrations, queryFn: api.getIntegrations });

export const useImports = () =>
  useQuery({ queryKey: queryKeys.imports, queryFn: async () => (await api.getImports()).imports });

/** The public recall feed the patient app matches against. Callers may set a polling interval. */
export const usePublicFeed = (options: { refetchInterval?: number } = {}) =>
  useQuery({
    queryKey: queryKeys.publicFeed,
    queryFn: api.getPublicFeed,
    staleTime: 15_000,
    ...options,
  });

/** Looks up a pack for the verify page. A failed lookup is shown at once, not retried. */
export const useVerify = (query: api.VerifyQuery | null) =>
  useQuery({
    queryKey: queryKeys.verify(query ?? { code: "", lot: "" }),
    queryFn: () => api.verifyPack(query!),
    enabled: Boolean(query),
    retry: false,
  });

export const useInvitation = (token: string | undefined) =>
  useQuery({
    queryKey: queryKeys.invitation(token ?? ""),
    queryFn: () => api.getInvitation(token!),
    enabled: Boolean(token),
    retry: false,
  });

export const useReport = (id: string | undefined) =>
  useQuery({
    queryKey: queryKeys.report(id ?? ""),
    queryFn: () => api.getReport(id!),
    enabled: Boolean(id),
  });

/* Session mutations */

/**
 * Drops every cached answer except the session itself: decrypted reports, receipts, drafts,
 * invitations, the workspace and the rest. Called whenever the signed-in person changes or leaves
 * (signing out, signing in, an expired session), so nothing private outlives its session.
 *
 * `keep` is the query whose failure revealed an expired session. It stays, in its error state:
 * removing it while a screen still shows it would make that screen fetch it again, fail again
 * and loop. The next sign-in drops it with the rest.
 */
export function dropStaffCaches(client: QueryClient, keep?: Query<unknown, unknown, unknown>) {
  client.removeQueries({
    predicate: (query) => query.queryKey[0] !== queryKeys.session[0] && query !== keep,
  });
}

/**
 * After signing in, setting up or joining: show the new user straight away, recheck the session,
 * and drop everything cached for a previous user.
 */
function signedIn(client: QueryClient, result: AuthResult) {
  client.setQueryData<Session>(queryKeys.session, (current) =>
    current ? { ...current, user: result.user, csrf: result.csrf, setupRequired: false } : current,
  );
  client.invalidateQueries({ queryKey: queryKeys.session });
  dropStaffCaches(client);
}

export function useLogin() {
  const client = useQueryClient();
  return useMutation({ mutationFn: api.login, onSuccess: (result) => signedIn(client, result) });
}

export function useSetup() {
  const client = useQueryClient();
  return useMutation({ mutationFn: api.setup, onSuccess: (result) => signedIn(client, result) });
}

export function useJoin() {
  const client = useQueryClient();
  return useMutation({ mutationFn: api.join, onSuccess: (result) => signedIn(client, result) });
}

export function useLogout() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: api.logout,
    onSuccess: () => {
      client.setQueryData<Session>(queryKeys.session, (current) =>
        current ? { ...current, user: null, csrf: null } : current,
      );
      dropStaffCaches(client);
    },
  });
}

/* Ledger mutations */

interface CommandInput {
  name: string;
  payload: Record<string, unknown>;
  requestId?: string;
}

/**
 * Runs a ledger command and refreshes the workspace once it is committed. Callers should show
 * success only from `onSuccess`, never optimistically.
 */
export function useCommand<Result = Record<string, unknown>>() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ name, payload, requestId }: CommandInput) =>
      api.runCommand<Result>(name, payload, requestId),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: queryKeys.workspace });
      client.invalidateQueries({ queryKey: queryKeys.ledgerActivity });
    },
  });
}

export function useCreateInvitation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: api.createInvitation,
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.invitations }),
  });
}

export function useUploadDocument() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ file, isPublic = true }: { file: File; isPublic?: boolean }) =>
      api.uploadDocument(file, isPublic),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.workspace }),
  });
}

export function useImportEvents() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (events: FdaEvent[]) => api.importEvents(events),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.imports }),
  });
}

export const useFetchImports = () => useMutation({ mutationFn: api.fetchImports });

export function useReplayRecall() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: api.replayRecall,
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.workspace }),
  });
}
