/**
 * Flere mailadresser i ét felt. En forening kan have flere kontaktmails, så
 * flere kan få besked ved flytninger og aflysninger. De gemmes i det
 * eksisterende felt organizations.contactEmail adskilt af ", " (ingen ændring
 * af databasen), og alle steder der sender mails splitter listen igen.
 */

const EMAIL_RE = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;

/** Splitter på komma, semikolon, mellemrum og linjeskift. Fjerner tomme og dubletter (uafhængigt af store/små bogstaver). */
export function splitEmails(value: string | null | undefined): string[] {
  if (!value) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of value.split(/[,;\s]+/)) {
    const v = part.trim();
    if (!v) continue;
    const key = v.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(v);
  }
  return out;
}

/** Gør listen pæn til lagring: "a@x.dk, b@y.dk". Tom liste giver null. */
export function normalizeEmails(value: string | null | undefined): string | null {
  const list = splitEmails(value);
  return list.length > 0 ? list.join(", ") : null;
}

export function isValidEmail(value: string): boolean {
  return EMAIL_RE.test(value);
}

/** Returnerer de adresser i feltet, der ikke ligner en mailadresse. */
export function invalidEmails(value: string | null | undefined): string[] {
  return splitEmails(value).filter((e) => !EMAIL_RE.test(e));
}
