/** Map Settings UI version labels to API / SQLite file codes. */
export function normalizeBibleVersionForApi(version: string): string {
  const upper = version.trim().toUpperCase();
  if (upper.startsWith("KJV")) return "KJV";
  if (upper.startsWith("NIV")) return "NIV";
  if (upper.startsWith("NKJV")) return "NKJV";
  if (upper.startsWith("AMPC") || upper.startsWith("AMP")) return "AMPC";
  if (upper.startsWith("NLT")) return "NLT";
  if (upper.startsWith("MSG")) return "MSG";
  if (upper.startsWith("ASV")) return "ASV";
  return upper.split(/\s+/)[0] ?? "KJV";
}