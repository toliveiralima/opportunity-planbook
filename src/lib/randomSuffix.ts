/** Generate a fresh 96-bit suffix, including on HTTP intranet origins. */
export function randomSuffix(): string {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(12));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}
