import { NextRequest, NextResponse } from "next/server";
import { db, schema } from "@/db";
import { eq } from "drizzle-orm";
import { createHash } from "crypto";
import { splitEmails } from "@/lib/emails";
import { verifyPortalToken } from "@/lib/portalSession";

type Org = typeof schema.organizations.$inferSelect;

/** Må foreningen logge ind i portalen? (godkendt, ikke intern/arkiveret, "kan logge ind" slået til) */
export function isPortalEligible(o: Org): boolean {
  return (
    o.status === "godkendt" &&
    !o.internal &&
    !o.archived &&
    o.portalLogin !== false &&
    !o.name.startsWith("ZZ")
  );
}

/** Alle logind-berettigede foreninger, hvor mailadressen står som kontaktmail (uafhængigt af store/små bogstaver). */
export async function portalOrgsForEmail(email: string): Promise<Org[]> {
  const target = email.trim().toLowerCase();
  if (!target) return [];
  const all = await db.select().from(schema.organizations);
  return all
    .filter((o) => isPortalEligible(o) && splitEmails(o.contactEmail).some((e) => e.toLowerCase() === target))
    .sort((a, b) => a.name.localeCompare(b.name, "da"));
}

export function portalTokenFromRequest(req: NextRequest): string | null {
  const h = req.headers.get("authorization") ?? "";
  const m = /^Bearer\s+(\S+)$/i.exec(h);
  return m ? m[1] : null;
}

/** Den indloggede foreningsbruger (mailadresse) eller null. */
export async function getPortalEmail(req: NextRequest): Promise<string | null> {
  const payload = await verifyPortalToken(portalTokenFromRequest(req));
  return payload?.email ?? null;
}

/**
 * Kræver at forespørgslen kommer fra en indlogget foreningsbruger, som må handle på vegne af
 * foreningen `organizationId`. Rettigheden slås op i databasen ved HVER forespørgsel, så et
 * fjernet flueben / ændret kontaktmail virker med det samme.
 */
export async function requirePortalOrg(
  req: NextRequest,
  organizationId: string | undefined | null
): Promise<{ ok: true; email: string; org: Org } | { ok: false; res: NextResponse }> {
  const email = await getPortalEmail(req);
  if (!email) {
    return { ok: false, res: NextResponse.json({ error: "Log ind for at fortsætte", needLogin: true }, { status: 401 }) };
  }
  if (!organizationId) {
    return { ok: false, res: NextResponse.json({ error: "Ugyldig forespørgsel" }, { status: 400 }) };
  }
  const [org] = await db.select().from(schema.organizations).where(eq(schema.organizations.id, organizationId));
  const allowed =
    !!org && isPortalEligible(org) && splitEmails(org.contactEmail).some((e) => e.toLowerCase() === email);
  if (!allowed) {
    return {
      ok: false,
      res: NextResponse.json({ error: "Du har ikke adgang til denne forening", needLogin: true }, { status: 403 }),
    };
  }
  return { ok: true, email, org };
}

/** Hash af en engangskode (koden gemmes aldrig i klartekst). */
export function hashCode(email: string, code: string): string {
  return createHash("sha256")
    .update(`${process.env.SESSION_SECRET ?? "lokal"}:portalkode:${email}:${code}`)
    .digest("hex");
}
