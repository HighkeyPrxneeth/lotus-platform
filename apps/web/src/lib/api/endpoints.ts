import { ApiError, getCsrfToken, request, RETRYABLE_CODES, isApiError } from "./client";
import { bytesToBase64 } from "@/lib/encoding";
import type {
  AnonymousUpload,
  AuditResponse,
  AuthResult,
  CodeNamespace,
  CommandResponse,
  CreatedInvitation,
  PendingInvitation,
  DocumentRecord,
  FdaEvent,
  FetchedImport,
  ImportBatch,
  IntegrationsResponse,
  Invitation,
  LedgerActivityItem,
  LedgerStatus,
  OrganizationType,
  PublicFeed,
  Report,
  ReplayResult,
  Session,
  SignedReceipt,
  VerifyResult,
  Workspace,
} from "./types";

/* Session and staff access */

export const getSession = () => request<Session>("/session");

export const setup = (body: { name: string; email: string; password: string }) =>
  request<AuthResult>("/setup", { body });

export const login = (body: { email: string; password: string }) =>
  request<AuthResult>("/login", { body });

export const logout = () => request<{ ok: true }>("/logout", { body: {} });

export const createInvitation = (body: {
  email: string;
  name: string;
  role: OrganizationType;
  orgId: string;
}) => request<CreatedInvitation>("/invitations", { body });

export const getInvitation = (token: string) =>
  request<Invitation>(`/invitations/${encodeURIComponent(token)}`);

export const join = (body: { token: string; password: string }) =>
  request<AuthResult>("/join", { body });

/* Workspace and ledger commands */

export const getWorkspace = () => request<Workspace>("/workspace");

const PENDING_KEY = "lotus.pending-commands";

function readPending(): Record<string, string> {
  try {
    return JSON.parse(sessionStorage.getItem(PENDING_KEY) ?? "{}") as Record<string, string>;
  } catch {
    return {};
  }
}

function writePending(pending: Record<string, string>) {
  try {
    sessionStorage.setItem(PENDING_KEY, JSON.stringify(pending));
  } catch {
    // Without storage a retry after reload gets a fresh id; the in-page retry still reuses it.
  }
}

async function commandFingerprint(name: string, payload: unknown) {
  const material = new TextEncoder().encode(
    JSON.stringify({ name, payload, csrf: getCsrfToken() }),
  );
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", material));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * Submits a ledger command. The request id is derived per (command, payload, session) and kept
 * until the outcome is known, so retrying after a timeout can never record the operation twice.
 */
export async function runCommand<Result = Record<string, unknown>>(
  name: string,
  payload: Record<string, unknown>,
  requestId?: string,
): Promise<CommandResponse<Result>> {
  const key = await commandFingerprint(name, payload);
  const pending = readPending();
  const id = requestId ?? pending[key] ?? crypto.randomUUID();
  writePending({ ...pending, [key]: id });
  const settle = () => {
    const current = readPending();
    delete current[key];
    writePending(current);
  };
  try {
    const result = await request<CommandResponse<Result>>("/commands", {
      body: { command: name, payload, requestId: id },
    });
    settle();
    return result;
  } catch (error) {
    if (!isApiError(error) || !RETRYABLE_CODES.has(error.code)) settle();
    throw error;
  }
}

export const getReceipt = (id: string) =>
  request<{ receipt: SignedReceipt }>(`/receipts/${encodeURIComponent(id)}`);

export const getReport = (id: string) =>
  request<{ report: Report; text: string }>(`/reports/${encodeURIComponent(id)}`);

export const getInvitations = () => request<{ pending: PendingInvitation[] }>("/invitations");

export const getAudit = () => request<AuditResponse>("/audit");

export const getIntegrations = () => request<IntegrationsResponse>("/integrations");

/* Documents and drafts */

export const MAX_DOCUMENT_BYTES = 5 * 1024 * 1024;

export async function uploadDocument(file: File, isPublic = true): Promise<DocumentRecord> {
  if (file.size > MAX_DOCUMENT_BYTES) throw new Error("Choose a document under 5 MB.");
  return request<DocumentRecord>("/documents", {
    body: {
      name: file.name,
      mime: file.type,
      public: isPublic,
      base64: bytesToBase64(new Uint8Array(await file.arrayBuffer())),
    },
  });
}

/** Documents download through a plain link so the browser handles the file. */
export const documentUrl = (id: string) => `/api/documents/${encodeURIComponent(id)}`;

/** The ledger-recorded SHA-256 of a document, read from its headers without downloading it. */
export async function getDocumentDigest(id: string): Promise<string | null> {
  const response = await fetch(documentUrl(id), { method: "HEAD", credentials: "same-origin" });
  if (!response.ok) throw new ApiError("NOT_FOUND", response.status);
  return response.headers.get("X-Content-SHA256");
}

export const getDraft = <T>(id: string) =>
  request<{ draft: T | null }>(`/drafts/${encodeURIComponent(id)}`);

export const saveDraft = (id: string, draft: unknown) =>
  request<{ ok: true }>(`/drafts/${encodeURIComponent(id)}`, { method: "PUT", body: draft });

/* Regulator: recall sources and sandbox replay */

export const getImports = () => request<{ imports: ImportBatch[] }>("/imports");

export const importEvents = (events: FdaEvent[]) =>
  request<ImportBatch>("/imports", { body: { events } });

export const fetchImports = () => request<FetchedImport>("/imports/fetch", { body: {} });

export const replayRecall = (body: { event: FdaEvent; instructions?: string }) =>
  request<ReplayResult>("/sandbox/replay", { body });

/* Public, cookie-free */

export const getPublicFeed = () => request<PublicFeed>("/public/feed");

export interface VerifyQuery {
  code: string;
  lot: string;
  namespace?: CodeNamespace;
}

export function verifyPack({ code, lot, namespace }: VerifyQuery) {
  const query = new URLSearchParams({ code, lot });
  if (namespace) query.set("namespace", namespace);
  return request<VerifyResult>(`/public/verify?${query}`);
}

export const getSafetyKey = () => request<{ jwk: JsonWebKey }>("/public/safety-key");

/* Anonymous relay (patient proofs) */

export const uploadAnonymousReport = (envelope: { v: 1; key: string; iv: string; data: string }) =>
  request<AnonymousUpload>("/anonymous/upload", { body: { envelope } });

export const submitAnonymous = (kind: "ack" | "report", proof: Record<string, unknown>) =>
  request<{ status: "committed"; result: Record<string, unknown> }>(`/anonymous/${kind}`, {
    body: proof,
  });

/* Ledger observability */

export const getLedgerStatus = () => request<LedgerStatus>("/ledger/status");

export const getLedgerActivity = (limit = 25) =>
  request<{ items: LedgerActivityItem[] }>(`/ledger/activity?limit=${limit}`);
