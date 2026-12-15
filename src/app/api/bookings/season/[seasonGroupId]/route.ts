import { NextRequest, NextResponse } from "next/server";
import { db, schema } from "@/db";
import { eq } from "drizzle-orm";
import { logAudit } from "@/lib/audit";
import { localISODate, nowLocalDateTimeString } from "@/lib/date";
import { seasonCancellationMessage } from "@/lib/ai/messages";
import { newId } from "@/lib/ids";
import { resolveNotificationRecipients } from "@/lib/notifications";
import { revokeAccessCodesForBookings } from "@/lib/accessCodes";
import { sendNotification } from "@/lib/mailer";
import { invalidEmails, normalizeEmails, splitEmails } from "@/lib/emails";

/**
 * Aflyser en HEL sæson på én gang - alle forekomster der ikke allerede er
 * overstået eller aflyst - i stedet for at skulle aflyse hver uges forekomst
 * for sig i kalenderen. Allerede overståede forekomster (før i dag) røres
 * ikke, så bookinghistorikken for sæsonen forbliver intakt.
 */
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ seasonGroupId: string }> }) {
  const { seasonGroupId } = await params;
  // "silent" = "Slet hele sæsonen stille": ingen aflysningsliste, ingen mail.
  // "email" = mailadresse(r) skrevet ind ved aflysningen, fordi sæsonen ingen modtager havde - gemmes på de aflyste forekomster.
  const { reason, silent, email } = (await req.json().catch(() => ({}))) as { reason?: string; silent?: boolean; email?: string };
  if (email && !silent) {
    const bad = invalidEmails(email);
    if (bad.length > 0) return NextResponse.json({ error: `Ugyldig mailadresse: ${bad.join(", ")}` }, { status: 400 });
  }
  const cancelledAt = nowLocalDateTimeString();
  const rows = await db.select().from(schema.bookings).where(eq(schema.bookings.seasonGroupId, seasonGroupId));
  if (rows.length === 0) return NextResponse.json({ error: "Ikke fundet" }, { status: 404 });

  const todayStr = localISODate();
  const toCancel = rows
    .filter((b) => b.status !== "aflyst" && b.startsAt.slice(0, 10) >= todayStr)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));

  if (email && !silent) {
    for (let i = 0; i < toCancel.length; i++) {
      const merged = normalizeEmails([...splitEmails(toCancel[i].contactEmail), ...splitEmails(email)].join(", "));
      if (!merged) continue;
      await db.update(schema.bookings).set({ contactEmail: merged }).where(eq(schema.bookings.id, toCancel[i].id));
      toCancel[i] = { ...toCancel[i], contactEmail: merged };
    }
  }

  for (const booking of toCancel) {
    await db.update(schema.bookings).set(silent ? { status: "aflyst" } : { status: "aflyst", cancelledAt, cancelReason: reason?.trim() || null }).where(eq(schema.bookings.id, booking.id));
    await logAudit("booking", booking.id, silent ? "slettet stille" : "aflyst", "Aflyst som del af hele sæsonen");
  }

  // Spær evt. dørkoder i WeAccess for de aflyste forekomster (i praksis
  // sjældent relevant - sæsoner er næsten altid foreningsbookinger uden kode).
  await revokeAccessCodesForBookings(toCancel.map((b) => b.id));

  // Én samlet aflysningsmail for hele sæsonen (ikke én pr. forekomst).
  const first = toCancel[0];
  if (first && !silent) {
    const recipients = await resolveNotificationRecipients(first);
    if (recipients.length > 0) {
      const [facility] = await db.select().from(schema.facilities).where(eq(schema.facilities.id, first.facilityId));
      const weekday = first.recurrenceRule?.weekday ?? new Date(`${first.startsAt.slice(0, 10)}T00:00:00`).getDay();
      const message = seasonCancellationMessage({
        facilityName: facility?.name ?? "faciliteten",
        weekday,
        startTime: first.startsAt.slice(11, 16),
        endTime: first.endsAt.slice(11, 16),
        cancelledFrom: first.startsAt.slice(0, 10),
        recipientName: first.contactName ?? undefined,
      });
      for (const recipient of recipients) {
        await sendNotification({
          id: newId("notif"),
          bookingId: first.id,
          type: "aflysning",
          recipient,
          subject: "Aflysning af jeres sæsonbooking",
          body: message,
        });
      }
    }
  }

  return NextResponse.json({ cancelledBookingIds: toCancel.map((b) => b.id) });
}
