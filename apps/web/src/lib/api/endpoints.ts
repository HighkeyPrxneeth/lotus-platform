// One function per API route, grouped by area. Each returns the parsed response or throws an
// ApiError (see client.ts). Screens usually reach these through the hooks in queries.ts.
import { ApiError, getCsrfToken, request, RETRYABLE_CODES, isApiError } from "./client";
import { bytesToBase64, sha256Hex } from "@/lib/encoding";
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

/**
 * sessionStorage key for commands sent but not yet settled: a map from each command's fingerprint
 * to the request id it was sent with. sessionStorage lasts for the tab, so a reload keeps it.
 */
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

/**
 * A SHA-256 fingerprint of the command, its payload and the session's CSRF token. The same
 * command in the same session gets the same fingerprint, so it finds its earlier request id.
 */
async function commandFingerprint(name: string, payload: unknown) {
  const material = new TextEncoder().encode(
    JSON.stringify({ name, payload, csrf: getCsrfToken() }),
  );
  return sha256Hex(material);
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
  // Reuse the id of an unsettled attempt at this same command; otherwise start a new one.
  const id = requestId ?? pending[key] ?? crypto.randomUUID();
  writePending({ ...pending, [key]: id });
  // Once the outcome is known, the next identical command is a new operation with a new id.
  const forgetRequestId = () => {
    const current = readPending();
    delete current[key];
    writePending(current);
  };
  try {
    const result = await request<CommandResponse<Result>>("/commands", {
      body: { command: name, payload, requestId: id },
    });
    forgetRequestId();
    return result;
  } catch (error) {
    // A plain refusal is a known outcome. For a timeout or outage the command may have gone
    // through, so the id is kept for the retry.
    if (!isApiError(error) || !RETRYABLE_CODES.has(error.code)) forgetRequestId();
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

/** The largest document the API accepts: 5 MB. */
export const MAX_DOCUMENT_BYTES = 5 * 1024 * 1024;

/** Uploads a file as base64 in a JSON body. Public documents can be opened from the verify page. */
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

/** A saved draft: private working data stored sealed on the server for the signed-in person. */
export const getDraft = <T>(id: string) =>
  request<{ draft: T | null }>(`/drafts/${encodeURIComponent(id)}`);

export const saveDraft = (id: string, draft: unknown) =>
  request<{ ok: true }>(`/drafts/${encodeURIComponent(id)}`, { method: "PUT", body: draft });

/* Regulator (shown as "Safety authority"): recall sources and sandbox replay */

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

/** The safety authority's public key, which patients use to encrypt side-effect reports. */
export const getSafetyKey = () => request<{ jwk: JsonWebKey }>("/public/safety-key");

/* Anonymous relay (patient proofs) */

/** Uploads an encrypted side-effect report; the response says where it is stored for the proof. */
export const uploadAnonymousReport = (envelope: { v: 1; key: string; iv: string; data: string }) =>
  request<AnonymousUpload>("/anonymous/upload", { body: { envelope } });

/** Sends a recall acknowledgement or report with its zero-knowledge proof, without any cookie. */
export const submitAnonymous = (kind: "ack" | "report", proof: Record<string, unknown>) =>
  request<{ status: "committed"; result: Record<string, unknown> }>(`/anonymous/${kind}`, {
    body: proof,
  });

/* Ledger observability */

export const getLedgerStatus = () => request<LedgerStatus>("/ledger/status");

export const getLedgerActivity = (limit = 25) =>
  request<{ items: LedgerActivityItem[] }>(`/ledger/activity?limit=${limit}`);
