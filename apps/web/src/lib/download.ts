// Saving files the app creates (receipts, audit exports, documents, backups) to the device.
/** Saves data as a file through the browser's normal download prompt. */
export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  // The browser has taken its copy, so the temporary blob: address can be released.
  URL.revokeObjectURL(url);
}
