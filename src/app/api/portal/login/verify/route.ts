import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "crypto";
import { db, schema } from "@/db";
import { and, eq, gt } from "drizzle-orm";
import { createPortalToken } from "@/lib/portalSession";
import { hashCode, portalOrgsForEmail } from "@/lib/portalAuth";
import { logAudit } from "@/lib/audit";

const MAX_ATTEMPTS = 5;

/** Foreningsportalens login, trin 2: mailadresse + kode -> token (og de foreninger man må handle for). */
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { email?: string; code?: string };
  const email = String(body.email ?? "").trim().toLowerCase();
  const code = String(body.code ?? "").replace(/\D/g, "");
  if (!email || code.length !== 6) {
    return NextResponse.json({ error: "Skriv den 6-cifrede kode fra mailen" }, { status: 400 });
  }
  const now = Math.floor(Date.now() / 1000);
  const rows = await db
    .select()
    .from(schema.portalLoginCodes)
    .where(and(eq(schema.portalLoginCodes.email, email), gt(schema.portalLoginCodes.expiresAt, now)));
  const valid = rows.filter((r) => r.attempts < MAX_ATTEMPTS).sort((a, b) => b.createdAt - a.createdAt);
  if (valid.length === 0) {
    return NextResponse.json({ error: "Koden er udløbet eller brugt for mange gange. Bed om en ny kode." }, { status: 400 });
  }
  const target = Buffer.from(hashCode(email, code));
  const match = valid.find((r) => {
    const h = Buffer.from(r.codeHash);
    return h.length === target.length && timingSafeEqual(h, target);
  });
  if (!match) {
    // Tæl forsøg op på alle gyldige koder for adressen.
    for (const r of valid) {
      await db
        .update(schema.portalLoginCodes)
        .set({ attempts: r.attempts + 1 })
        .where(eq(schema.portalLoginCodes.id, r.id));
    }
    return NextResponse.json({ error: "Forkert kode. Prøv igen." }, { status: 400 });
  }
  await db.delete(schema.portalLoginCodes).where(eq(schema.portalLoginCodes.email, email));
  const orgs = await portalOrgsForEmail(email);
  if (orgs.length === 0) {
    return NextResponse.json({ error: "Denne adresse har ikke adgang." }, { status: 403 });
  }
  const token = await createPortalToken(email);
  await logAudit("organization", orgs[0].id, "portal_login", `Foreningslogin via mail (${email})`, email);
  return NextResponse.json({ token, email, organizations: orgs.map((o) => ({ id: o.id, name: o.name })) });
}
