import { NextRequest, NextResponse } from "next/server";
import { db, schema } from "@/db";
import { and, eq } from "drizzle-orm";
import { getSessionUser } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { sendNotification } from "@/lib/mailer";
import { newId } from "@/lib/ids";
import { formatDaDate, formatDaTime } from "@/lib/ai/messages";

/** Kontrolgebyret ved misbrug af en onlinebooking - står i handelsbetingelserne (/book/vilkaar, punkt 10). */
export const KONTROLGEBYR_KR = 750;

/**
 * Registrerer et kontrolgebyr på en onlinebooking og sender kunden en besked med
 * årsagen. Systemet trækker ALDRIG penge selv - gebyret skal opkræves
 * særskilt (betalingsanmodning/faktura), og kunden får ingen kortbelastning.
 * Kun personale (admin/medarbejder). Én gang pr. booking.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user || (user.role !== "admin" && user.role !== "medarbejder")) {
    return NextResponse.json({ error: "Kun personalet kan opkræve kontrolgebyr" }, { status: 403 });
  }
  const { id } = await params;
  const { reason } = (await req.json().catch(() => ({}))) as { reason?: string };
  const why = String(reason ?? "").trim();
  if (why.length < 5) {
    return NextResponse.json({ error: "Skriv en kort beskrivelse af misbruget (mindst 5 tegn)" }, { status: 400 });
  }

  const [booking] = await db.select().from(schema.bookings).where(eq(schema.bookings.id, id));
  if (!booking) return NextResponse.json({ error: "Booking ikke fundet" }, { status: 404 });
  if (booking.source !== "portal") {
    return NextResponse.json({ error: "Kontrolgebyr gælder kun bookinger købt online (privatportalen)" }, { status: 400 });
  }
  if (!booking.contactEmail) {
    return NextResponse.json({ error: "Bookingen har ingen e-mailadresse at sende beskeden til" }, { status: 400 });
  }
  const [already] = await db
    .select()
    .from(schema.auditLog)
    .where(and(eq(schema.auditLog.entityId, id), eq(schema.auditLog.action, "kontrolgebyr")));
  if (already) {
    return NextResponse.json({ error: "Der er allerede registreret et kontrolgebyr på denne booking" }, { status: 409 });
  }

  const [facility] = await db.select().from(schema.facilities).where(eq(schema.facilities.id, booking.facilityId));
  const facilityName = facility?.name ?? "lokalet";
  await logAudit("booking", id, "kontrolgebyr", `Kontrolgebyr ${KONTROLGEBYR_KR} kr. - ${why}`, user.name);

  await sendNotification({
    id: newId("notif"),
    bookingId: id,
    type: "kontrolgebyr",
    recipient: booking.contactEmail,
    subject: "Kontrolgebyr for din booking",
    body: `Hej${booking.contactName ? ` ${booking.contactName}` : ""}

Vi har registreret, at din booking ikke blev brugt efter handelsbetingelserne:

${facilityName}
${formatDaDate(booking.startsAt)}
${formatDaTime(booking.startsAt)} - ${formatDaTime(booking.endsAt)}

Det vi har set: ${why}

Ifølge handelsbetingelserne (punkt 10, Misbrug og kontrolgebyr), som du accepterede ved bestillingen, opkræver vi derfor et kontrolgebyr på ${KONTROLGEBYR_KR} kr. Du modtager en betalingsanmodning fra os særskilt. Der trækkes ikke penge fra dit kort.

Er du uenig, eller mener du, at der er sket en fejl, så svar på denne mail eller ring til os på 89 59 11 25, så ser vi på det.

Klagevejledning
Du kan klage over kontrolgebyret, hvis du mener, det er uberettiget:
1. Kontakt os først. Skriv til gic@grenaa-ic.dk eller ring på 89 59 11 25, og fortæl hvad du er uenig i. Vi svarer hurtigst muligt og vurderer sagen på ny. Er gebyret opkrævet ved en fejl, eller er det urimeligt i forhold til det, der skete, frafalder eller nedsætter vi det.
2. Kan vi ikke blive enige, kan du som forbruger klage til Center for Klageløsning (Forbrugerklagenævnet), Nævnenes Hus, Toldboden 2, 8800 Viborg. Du klager digitalt på naevneneshus.dk. Nævnet kræver, at du først har rettet henvendelse til os, og at du betaler et klagegebyr, som du får tilbage, hvis du får fuldt medhold.
Du kan også altid få prøvet sagen ved de almindelige domstole.

Venlig hilsen
Djurslands Bank GRENAA ARENA`,
  });

  return NextResponse.json({ ok: true, amount: KONTROLGEBYR_KR });
}
