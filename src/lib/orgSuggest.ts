import { splitEmails } from "@/lib/emails";

/**
 * Foreslår foreninger med et navn der ligner en bookings titel (og evt. kontaktnavn),
 * så en manglende mailadresse kan hentes fra foreningen i stedet for at skulle skrives ind.
 * Rent klient-/serverneutralt (ingen databaseadgang) - får foreningerne ind som liste.
 */

export interface SuggestOrg {
  id: string;
  name: string;
  contactEmail: string | null;
  status?: string;
  archived?: boolean | null;
  internal?: boolean | null;
}

export interface OrgSuggestion {
  orgId: string;
  orgName: string;
  email: string;
  score: number;
}

// Ord der står i mange navne og derfor ikke siger noget om, hvilken forening der menes.
const STOPWORDS = new Set([
  "forening", "foreningen", "klub", "klubben", "grenaa", "grena", "gic", "gif", "djursland", "djurslands",
  "og", "i", "af", "for", "til", "den", "det", "de", "en", "et", "med", "pa", "paa", "ved",
  "hal", "halen", "hallen", "sal", "salen", "multisalen", "traening", "traeningshallen", "opvisningshallen",
  "booking", "møde", "moede", "arrangement", "kursus", "fest", "gymnastik", "svoemning", "svømning",
]);

function fold(s: string): string {
  return s
    .toLowerCase()
    .replace(/æ/g, "ae")
    .replace(/ø/g, "oe")
    .replace(/å/g, "aa")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function tokens(s: string): string[] {
  return fold(s)
    .split(" ")
    .filter((t) => t.length >= 3 && !STOPWORDS.has(t));
}

/** Ligheden mellem to ord (0-1) via Levenshtein-afstand. */
function wordSimilarity(a: string, b: string): number {
  if (a === b) return 1;
  const n = a.length;
  const m = b.length;
  if (Math.abs(n - m) > 3) return 0;
  const prev = Array.from({ length: m + 1 }, (_, j) => j);
  for (let i = 1; i <= n; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= m; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return 1 - prev[m] / Math.max(n, m);
}

function scoreOrg(queryTokens: string[], queryFolded: string, org: SuggestOrg): number {
  const orgFolded = fold(org.name);
  if (!orgFolded) return 0;
  // Foreningens fulde navn står i titlen (eller omvendt) - stærkeste signal.
  if (queryFolded && (queryFolded.includes(orgFolded) || (queryFolded.length >= 4 && orgFolded.includes(queryFolded)))) return 1;
  const orgTokens = tokens(org.name);
  if (orgTokens.length === 0 || queryTokens.length === 0) return 0;
  // For hvert ord i foreningens navn: det bedste match blandt titlens ord.
  let total = 0;
  for (const ot of orgTokens) {
    let best = 0;
    for (const qt of queryTokens) {
      let s = wordSimilarity(ot, qt);
      // Ét ord der starter det andet ("glente" / "glentereden") tæller også.
      if (s < 0.85 && Math.min(ot.length, qt.length) >= 5 && (ot.startsWith(qt) || qt.startsWith(ot))) s = 0.85;
      if (s > best) best = s;
    }
    total += best >= 0.75 ? best : 0;
  }
  return total / orgTokens.length;
}

/** De bedste forslag (højst `limit`) blandt foreninger der har en mailadresse. */
export function suggestOrgEmails(
  texts: Array<string | null | undefined>,
  orgs: SuggestOrg[],
  limit = 3
): OrgSuggestion[] {
  const joined = texts.filter(Boolean).join(" ");
  const queryFolded = fold(texts.filter(Boolean)[0] ?? "");
  const queryTokens = tokens(joined);
  const out: OrgSuggestion[] = [];
  for (const org of orgs) {
    if (org.archived || org.status === "afvist") continue;
    const emails = splitEmails(org.contactEmail);
    if (emails.length === 0) continue;
    const score = scoreOrg(queryTokens, queryFolded, org);
    if (score >= 0.7) out.push({ orgId: org.id, orgName: org.name, email: emails.join(", "), score });
  }
  return out.sort((a, b) => b.score - a.score || a.orgName.localeCompare(b.orgName, "da")).slice(0, limit);
}
