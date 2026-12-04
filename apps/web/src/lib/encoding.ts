/** Base64 for binary payloads (documents, encrypted envelopes). Chunked to stay under call limits. */
export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let index = 0; index < bytes.length; index += 8192)
    binary += String.fromCharCode(...bytes.subarray(index, index + 8192));
  return btoa(binary);
}

export function base64ToBytes(value: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(value), (character) => character.charCodeAt(0));
}

/** Text as URL-safe base64 with no padding, for putting JSON inside a link. */
export const textToBase64Url = (text: string) =>
  bytesToBase64(new TextEncoder().encode(text))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");

export const base64UrlToText = (value: string) =>
  new TextDecoder().decode(base64ToBytes(value.replaceAll("-", "+").replaceAll("_", "/")));

/** SHA-256 of some bytes, as 64 lowercase hex characters. */
export async function sha256Hex(data: BufferSource): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
