import { NextRequest, NextResponse } from "next/server";
import { db, schema } from "@/db";
import { inArray } from "drizzle-orm";
import { getSessionUser } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { newId } from "@/lib/ids";
import { sendNotification } from "@/lib/mailer";
import { isValidEmail, splitEmails } from "@/lib/emails";

const MAX_PER_CALL = 15;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Indsætter foreningens navn (og kontaktperson) i teksten: {FORENING} og {KONTAKTPERSON}. */
function fill(text: string, org: { name: string; contactName: string | null }): string {
  return text.split("{FORENING}").join(org.name).split("{KONTAKTPERSON}").join(org.contactName ?? "");
}

/**
 * Fællesmail til foreninger (fx "meld ind hvis kontaktpersonen eller mailen skal ændres").
 * Kun personale. Klienten sender foreningerne i små portioner (orgIds, højst 15 ad gangen),
 * så der kan vises fremdrift, og så en enkelt forespørgsel aldrig kører i minutter.
 * Med testTo sendes ÉN prøvemail (med første forenings navn) til den adresse - uden at røre foreningerne.
 * Hver forening får mailen på alle sine adresser, og beskederne ses under Beskeder (type "Fællesmail").
 */
export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user || (user.role !== "admin" && user.role !== "medarbejder")) {
    return NextResponse.json({ error: "Kun personalet kan sende fællesmail" }, { status: 403 });
  }
  const body = (await req.json().catch(() => ({}))) as {
    subject?: string;
    body?: string;
    orgIds?: string[];
    testTo?: string;
  };
  const subject = String(body.subject ?? "").trim();
  const text = String(body.body ?? "").trim();
  if (!subject || !text) {
    return NextResponse.json({ error: "Skriv både emne og tekst" }, { status: 400 });
  }

  // Prøvemail
  if (body.testTo !== undefined) {
    const to = String(body.testTo || user.email).trim();
    if (!isValidEmail(to)) return NextResponse.json({ error: "Ugyldig mailadresse til prøvemail" }, { status: 400 });
    const sample = { name: "Eksempelforening", contactName: null };
    await sendNotification({
      id: newId("notif"),
      bookingId: null,
      type: "foreningsmail",
      recipient: to,
      subject: "[PRØVE] " + fill(subject, sample),
      body: fill(text, sample),
    });
    return NextResponse.json({ ok: true, testSentTo: to });
  }

  const ids = Array.isArray(body.orgIds) ? body.orgIds.filter((x) => typeof x === "string") : [];
  if (ids.length === 0) return NextResponse.json({ error: "Ingen foreninger valgt" }, { status: 400 });
  if (ids.length > MAX_PER_CALL) {
    return NextResponse.json({ error: `Højst ${MAX_PER_CALL} foreninger ad gangen` }, { status: 400 });
  }

  const orgs = await db.select().from(schema.organizations).where(inArray(schema.organizations.id, ids));
  let sent = 0;
  const skipped: string[] = [];
  for (const org of orgs) {
    const recipients = splitEmails(org.contactEmail);
    const eligible = org.status === "godkendt" && !org.archived && !org.internal && recipients.length > 0;
    if (!eligible) {
      skipped.push(org.name);
      continue;
    }
    await sendNotification({
      id: newId("notif"),
      bookingId: null,
      type: "foreningsmail",
      recipient: recipients.join(", "),
      subject: fill(subject, org),
      body: fill(text, org),
    });
    await logAudit("organization", org.id, "faellesmail", `Fællesmail sendt: ${subject}`, user.name);
    sent++;
    // Resend tillader få kald i sekundet.
    await sleep(600 * recipients.length);
  }
  return NextResponse.json({ ok: true, sent, skipped });
}
