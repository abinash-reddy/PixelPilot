/** Stable, dependency-free 64-bit-ish hash (two FNV-1a passes). Used to key image assets by prompt on both client and server. */
export function hashPrompt(value: string): string {
  const input = value.trim().toLowerCase().replace(/\s+/g, " ");
  let a = 0x811c9dc5;
  let b = 0x01000193;
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    a = Math.imul(a ^ code, 0x01000193);
    b = Math.imul(b ^ (code + i), 0x85ebca6b);
  }
  return (a >>> 0).toString(16).padStart(8, "0") + (b >>> 0).toString(16).padStart(8, "0");
}
