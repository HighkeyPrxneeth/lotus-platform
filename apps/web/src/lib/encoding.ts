// Conversions between bytes and text: base64 (binary as plain letters, digits, + and /), its
// link-safe variant, and SHA-256 fingerprints written as hex.
/**
 * Base64 for binary payloads (documents, encrypted envelopes). btoa only takes a string with one
 * character per byte, and String.fromCharCode takes each byte as a separate argument; browsers cap
 * how many arguments one call may have, so the bytes are converted 8192 at a time.
 */
export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let index = 0; index < bytes.length; index += 8192)
    binary += String.fromCharCode(...bytes.subarray(index, index + 8192));
  return btoa(binary);
}

/** The bytes a base64 string stands for. Throws on text that is not base64. */
export function base64ToBytes(value: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(value), (character) => character.charCodeAt(0));
}

/**
 * Text as URL-safe base64 with no padding, for putting JSON inside a link: "+" and "/" mean
 * something in a URL, so they become "-" and "_", and the trailing "=" padding is dropped.
 */
export const textToBase64Url = (text: string) =>
  bytesToBase64(new TextEncoder().encode(text))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");

/** Reverses textToBase64Url. atob accepts the missing padding, so it is not added back. */
export const base64UrlToText = (value: string) =>
  new TextDecoder().decode(base64ToBytes(value.replaceAll("-", "+").replaceAll("_", "/")));

/** SHA-256 of some bytes, as 64 lowercase hex characters. */
export async function sha256Hex(data: BufferSource): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
