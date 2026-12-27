import { NextRequest, NextResponse } from "next/server";
import { randomInt } from "crypto";
import { db, schema } from "@/db";
import { and, eq, gt, lt } from "drizzle-orm";
import { newId } from "@/lib/ids";
import { isValidEmail } from "@/lib/emails";
import { sendMail } from "@/lib/mailer";
import { hashCode, portalOrgsForEmail } from "@/lib/portalAuth";

const CODE_TTL_SECONDS = 10 * 60;
const MAX_CODES_PER_WINDOW = 3;
const WINDOW_SECONDS = 10 * 60;

/**
 * Foreningsportalens login, trin 1: foreningen skriver en mailadresse, og HVIS den står som
 * kontaktmail på en forening, der må logge ind, sendes en 6-cifret engangskode. Svaret er
 * altid det samme, uanset om adressen findes (så ingen kan udforske hvilke adresser der er
 * registreret). Højst 3 koder pr. adresse pr. 10 minutter.
 */
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { email?: string };
  const email = String(body.email ?? "").trim().toLowerCase();
  if (!isValidEmail(email)) {
    return NextResponse.json({ error: "Skriv en gyldig mailadresse" }, { status: 400 });
  }
  const now = Math.floor(Date.now() / 1000);
  await db.delete(schema.portalLoginCodes).where(lt(schema.portalLoginCodes.expiresAt, now - 3600));

  const recent = await db
    .select()
    .from(schema.portalLoginCodes)
    .where(and(eq(schema.portalLoginCodes.email, email), gt(schema.portalLoginCodes.createdAt, now - WINDOW_SECONDS)));
  if (recent.length >= MAX_CODES_PER_WINDOW) {
    return NextResponse.json({ error: "Der er sendt flere koder for nylig. Vent et par minutter og prøv igen." }, { status: 429 });
  }

  const orgs = await portalOrgsForEmail(email);
  if (orgs.length > 0) {
    const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
    await db.insert(schema.portalLoginCodes).values({
      id: newId("plc"),
      email,
      codeHash: hashCode(email, code),
      expiresAt: now + CODE_TTL_SECONDS,
      attempts: 0,
      createdAt: now,
    });
    // Sendes direkte (ikke via notifikationsloggen), så koden ikke står i "Beskeder".
    await sendMail({
      to: email,
      subject: `Din kode til booking: ${code}`,
      text:
        `Hej\n\nDin kode til at logge ind på foreningsbookingen hos Djurslands Bank GRENAA ARENA er:\n\n${code}\n\n` +
        `Koden virker i 10 minutter. Hvis du ikke selv har bedt om den, kan du blot se bort fra denne mail.\n\n` +
        `Venlig hilsen\nDjurslands Bank GRENAA ARENA`,
    });
  }
  return NextResponse.json({ ok: true });
}
