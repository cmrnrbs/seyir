/** Whether a text is an address the URL class can read. (URL.canParse itself is newer than the web engine of webOS 24.) */
export function canParse(value: string): boolean {
  try {
    new URL(value);
    return true;
  } catch {
    return false;
  }
}
