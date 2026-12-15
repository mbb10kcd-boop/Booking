import { NextRequest, NextResponse } from "next/server";
import { db, schema } from "@/db";
import { and, eq, isNull } from "drizzle-orm";
import { logAudit } from "@/lib/audit";
import { invalidEmails, normalizeEmails } from "@/lib/emails";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [org] = await db.select().from(schema.organizations).where(eq(schema.organizations.id, id));
  if (!org) return NextResponse.json({ error: "Ikke fundet" }, { status: 404 });
  const bookings = await db.select().from(schema.bookings).where(eq(schema.bookings.organizationId, id));
  return NextResponse.json({ ...org, bookings });
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json();
  if ("contactEmail" in body) {
    const bad = invalidEmails(body.contactEmail);
    if (bad.length > 0) {
      return NextResponse.json({ error: `Ugyldig mailadresse: ${bad.join(", ")}` }, { status: 400 });
    }
    body.contactEmail = normalizeEmails(body.contactEmail);
  }
  const [before] = await db.select().from(schema.organizations).where(eq(schema.organizations.id, id));
  await db.update(schema.organizations).set(body).where(eq(schema.organizations.id, id));
  await logAudit("organization", id, "opdateret", JSON.stringify(body));
  const [org] = await db.select().from(schema.organizations).where(eq(schema.organizations.id, id));

  // Bookinger får en kopi af foreningens mail, når de oprettes (og kalenderen viser den kopi).
  // Rettes foreningens mail, opdateres kopien på de bookinger, der stadig har foreningens GAMLE
  // mail (eller ingen). Bookinger med en anden, bevidst valgt kontaktmail røres ikke.
  let updatedBookings = 0;
  if (before && org && "contactEmail" in body) {
    const oldNorm = normalizeEmails(before.contactEmail) ?? "";
    const newNorm = org.contactEmail ?? null;
    if (oldNorm !== (newNorm ?? "")) {
      const rows = await db
        .select({ contactEmail: schema.bookings.contactEmail })
        .from(schema.bookings)
        .where(eq(schema.bookings.organizationId, id));
      const staleValues = new Set<string | null>();
      for (const r of rows) {
        if ((normalizeEmails(r.contactEmail) ?? "") === oldNorm) {
          staleValues.add(r.contactEmail);
          updatedBookings++;
        }
      }
      for (const value of staleValues) {
        await db
          .update(schema.bookings)
          .set({ contactEmail: newNorm })
          .where(
            and(
              eq(schema.bookings.organizationId, id),
              value === null ? isNull(schema.bookings.contactEmail) : eq(schema.bookings.contactEmail, value),
            ),
          );
      }
      if (updatedBookings > 0) {
        await logAudit(
          "organization",
          id,
          "mail_opdateret_paa_bookinger",
          `Kontaktmail rettet fra "${before.contactEmail ?? ""}" til "${newNorm ?? ""}" på ${updatedBookings} bookinger`,
        );
      }
    }
  }
  return NextResponse.json({ ...org, updatedBookings });
}

/**
 * Sletter en forening PERMANENT - kun tilladt hvis den ikke har nogen
 * bookinger (hverken aktive eller historiske), så vi aldrig mister
 * bookinghistorik eller efterlader bookinger med en organizationId, der
 * peger på ingenting. Har foreningen bookinger, skal den i stedet arkiveres
 * (PATCH { archived: true }) - se /foreninger.
 */
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [org] = await db.select().from(schema.organizations).where(eq(schema.organizations.id, id));
  if (!org) return NextResponse.json({ error: "Ikke fundet" }, { status: 404 });

  const bookings = await db.select({ id: schema.bookings.id }).from(schema.bookings).where(eq(schema.bookings.organizationId, id));
  if (bookings.length > 0) {
    return NextResponse.json(
      { error: `Foreningen har ${bookings.length} booking(er) og kan ikke slettes permanent - arkivér den i stedet.` },
      { status: 400 },
    );
  }

  await db.delete(schema.organizations).where(eq(schema.organizations.id, id));
  await logAudit("organization", id, "slettet", `Forening "${org.name}" slettet permanent`);
  return NextResponse.json({ ok: true });
}
