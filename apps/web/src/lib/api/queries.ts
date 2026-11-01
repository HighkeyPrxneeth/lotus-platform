import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import * as api from "./endpoints";
import type { AuthResult, FdaEvent, Session, Workspace } from "./types";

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

export const useSession = () =>
  useQuery({ queryKey: queryKeys.session, queryFn: api.getSession, staleTime: 30_000 });

export const useWorkspace = (enabled = true) =>
  useQuery({
    queryKey: queryKeys.workspace,
    queryFn: api.getWorkspace,
    enabled,
    staleTime: 10_000,
  });

/** Selects part of the workspace snapshot; components re-render only when that part changes. */
export const useWorkspaceSelect = <T>(select: (workspace: Workspace) => T) =>
  useQuery({ queryKey: queryKeys.workspace, queryFn: api.getWorkspace, select, staleTime: 10_000 });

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

export const usePublicFeed = (options: { refetchInterval?: number } = {}) =>
  useQuery({
    queryKey: queryKeys.publicFeed,
    queryFn: api.getPublicFeed,
    staleTime: 15_000,
    ...options,
  });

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

export const useDraft = <T>(id: string) =>
  useQuery({
    queryKey: queryKeys.draft(id),
    queryFn: async () => (await api.getDraft<T>(id)).draft,
  });

export const useReceipt = (id: string | undefined) =>
  useQuery({
    queryKey: queryKeys.receipt(id ?? ""),
    queryFn: async () => (await api.getReceipt(id!)).receipt,
    enabled: Boolean(id),
  });

export const useReport = (id: string | undefined) =>
  useQuery({
    queryKey: queryKeys.report(id ?? ""),
    queryFn: () => api.getReport(id!),
    enabled: Boolean(id),
  });

/* Session mutations */

function signedIn(client: QueryClient, result: AuthResult) {
  client.setQueryData<Session>(queryKeys.session, (current) =>
    current ? { ...current, user: result.user, csrf: result.csrf, setupRequired: false } : current,
  );
  client.invalidateQueries({ queryKey: queryKeys.session });
  client.removeQueries({ queryKey: queryKeys.workspace });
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
      for (const key of [
        queryKeys.workspace,
        queryKeys.audit,
        queryKeys.integrations,
        queryKeys.imports,
      ])
        client.removeQueries({ queryKey: key });
    },
  });
}

/* Ledger mutations */

export interface CommandInput {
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

export function useSaveDraft(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (draft: unknown) => api.saveDraft(id, draft),
    onSuccess: (_result, draft) => client.setQueryData(queryKeys.draft(id), draft),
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
