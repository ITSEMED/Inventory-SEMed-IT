export type SoftwareMatch = { name: string; matchedTerm: string };

/** Case-insensitive substring match; first keyword that matches wins. */
export function matchBlacklist(
  softwareNames: string[],
  activeKeywords: string[]
): Map<string, string> {
  const matches = new Map<string, string>();
  const keywords = activeKeywords.map((k) => k.toLowerCase());
  for (const name of softwareNames) {
    const lower = name.toLowerCase();
    const hit = keywords.find((k) => lower.includes(k));
    if (hit) matches.set(name, hit);
  }
  return matches;
}

/** Returns the matched EDR keyword found among the reported software names, or null. */
export function matchEdr(softwareNames: string[], edrKeywords: string[]): string | null {
  const keywords = edrKeywords.map((k) => k.toLowerCase());
  for (const name of softwareNames) {
    const lower = name.toLowerCase();
    const hit = keywords.find((k) => lower.includes(k));
    if (hit) return name;
  }
  return null;
}
