/** Encrypts and decrypts the documents and drafts the API keeps on disk. */
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * AES-256-GCM sealing for bytes stored at rest. Layout: iv(12) | tag(16) | ciphertext. The
 * iv is a fresh random nonce for each seal; the tag lets open() detect any change to the bytes.
 */
export interface Vault {
  seal(bytes: Uint8Array): Buffer;
  open(sealed: Uint8Array): Buffer;
}

export function createVault(key: Buffer): Vault {
  return {
    seal(bytes) {
      const iv = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", key, iv);
      const body = Buffer.concat([cipher.update(bytes), cipher.final()]);
      return Buffer.concat([iv, cipher.getAuthTag(), body]);
    },
    open(sealed) {
      const data = Buffer.from(sealed);
      const decipher = createDecipheriv("aes-256-gcm", key, data.subarray(0, 12));
      decipher.setAuthTag(data.subarray(12, 28));
      return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]);
    },
  };
}
