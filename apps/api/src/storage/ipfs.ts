/**
 * Stores encrypted documents in IPFS, a content-addressed file store: each file's address
 * (its CID) is derived from its bytes, so the same address always means the same bytes.
 */
import { HttpError } from "../http/errors.ts";
import { sha256 } from "../http/validation.ts";

/** A version 1 CID in its usual text form: "b" (base32) followed by lowercase base32 characters. */
const CID = /^b[a-z2-7]{20,120}$/;

interface IpfsLocation {
  cid: string;
  ciphertextDigest: string;
}

/**
 * Client for the RPC API of Kubo (the standard IPFS server). Only ciphertext is ever sent, so
 * IPFS never sees document plaintext.
 */
export class IpfsStore {
  readonly baseUrl: string;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl.replace(/\/$/, "");
  }

  /** Kubo's RPC API takes every call as a POST. */
  private async request(path: string, init: RequestInit = {}, timeoutMs = 15_000) {
    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}/api/v0/${path}`, {
        method: "POST",
        ...init,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      throw new HttpError(
        503,
        "IPFS_UNAVAILABLE",
        "The configured IPFS document service is unavailable.",
      );
    }
    if (!response.ok)
      throw new HttpError(503, "IPFS_FAILED", "The IPFS document operation failed.");
    return response;
  }

  /**
   * Adds and pins (keeps permanently) the bytes. Kubo answers one JSON line per item added;
   * the last line is the file itself.
   */
  async put(ciphertext: Uint8Array): Promise<IpfsLocation> {
    const form = new FormData();
    form.append("file", new Blob([ciphertext]), "encrypted-document.bin");
    const response = await this.request("add?pin=true&cid-version=1&raw-leaves=true", {
      body: form,
    });
    const lines = (await response.text()).trim().split("\n");
    const result = JSON.parse(lines.at(-1) ?? "{}") as { Hash?: string };
    if (!result.Hash || !CID.test(result.Hash)) throw new Error("Invalid CID returned by IPFS.");
    return { cid: result.Hash, ciphertextDigest: sha256(ciphertext) };
  }

  /** Fetches the bytes at a CID and checks them against the digest recorded on the ledger. */
  async get(cid: string, expectedDigest: string): Promise<Buffer> {
    if (!CID.test(cid)) throw new Error("Invalid document CID.");
    const response = await this.request(`cat?arg=${encodeURIComponent(cid)}`);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (sha256(bytes) !== expectedDigest)
      throw new HttpError(500, "DIGEST_MISMATCH", "IPFS ciphertext integrity check failed.");
    return bytes;
  }

  async health(timeoutMs = 15_000): Promise<{ Version: string }> {
    return (await this.request("version", {}, timeoutMs)).json() as Promise<{ Version: string }>;
  }

  async peerId(timeoutMs = 3_000): Promise<string | undefined> {
    const identity = (await (await this.request("id", {}, timeoutMs)).json()) as { ID?: string };
    return identity.ID;
  }
}
