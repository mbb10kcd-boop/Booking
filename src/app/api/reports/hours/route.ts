import { NextRequest, NextResponse } from "next/server";
import { db, schema } from "@/db";
import { and, eq, gt, lt, inArray } from "drizzle-orm";
import { getSessionUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** Statusser der tæller med som standard: bookinger der reelt bruger hallen. */
type Status = (typeof schema.bookings.$inferSelect)["status"];
const COUNTED: Status[] = ["reserveret", "bekraeftet", "betalt"];
/** Ekstra statusser man kan vælge at tage med (endnu ikke godkendt). */
const PENDING: Status[] = ["forespoergsel", "afventer_godkendelse", "midlertidig"];

function toMin(naive: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(naive);
  if (!m) return NaN;
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) / 60000;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Timeopgørelse: samlet antal timer for bookinger i en periode, til fakturering.
 *   GET /api/reports/hours?from=YYYY-MM-DD&to=YYYY-MM-DD[&org=<foreningsid>][&q=<tekst>][&facility=<id>][&pending=1]
 * - from/to er begge inkluderet. En booking der løber over periodens kant tælles kun for den del, der ligger i perioden.
 * - org: kun bookinger for den forening. q: tekst der skal findes i bookingens titel, foreningens navn eller kontaktperson.
 * - facility: kun den facilitet (og dens underfaciliteter).
 * - pending=1: tag også forespørgsler / afventende / midlertidige med (ellers kun reserveret, bekræftet og betalt).
 * Aflyste bookinger tælles ikke med, men antallet vises, så man kan se at de er sorteret fra.
 * Kun for personalet (admin/medarbejder).
 */
export async function GET(req: NextRequest) {
  const user = await getSessionUser();
  if (!user || (user.role !== "admin" && user.role !== "medarbejder")) {
    return NextResponse.json({ error: "Kun personalet kan se timeopgørelser" }, { status: 403 });
  }
  const sp = req.nextUrl.searchParams;
  const from = sp.get("from") ?? "";
  const to = sp.get("to") ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || to < from) {
    return NextResponse.json({ error: "Vælg en gyldig periode (fra-dato og til-dato)" }, { status: 400 });
  }
  const orgId = sp.get("org") || "";
  const q = (sp.get("q") ?? "").trim().toLowerCase();
  const facilityId = sp.get("facility") || "";
  const includePending = sp.get("pending") === "1";

  const rangeStart = `${from}T00:00:00`;
  const nextDay = new Date(Date.UTC(+to.slice(0, 4), +to.slice(5, 7) - 1, +to.slice(8, 10) + 1));
  const rangeEnd = `${nextDay.toISOString().slice(0, 10)}T00:00:00`;
  const rangeStartMin = toMin(rangeStart);
  const rangeEndMin = toMin(rangeEnd);

  const facilities = await db.select().from(schema.facilities);
  const facById = new Map(facilities.map((f) => [f.id, f]));
  let facilityIds: string[] | undefined;
  if (facilityId) {
    facilityIds = facilities.filter((f) => f.id === facilityId || f.parentId === facilityId).map((f) => f.id);
    if (facilityIds.length === 0) return NextResponse.json({ error: "Ukendt facilitet" }, { status: 400 });
  }

  const statuses: Status[] = includePending ? [...COUNTED, ...PENDING, "aflyst"] : [...COUNTED, "aflyst"];
  const rows = await db
    .select({ b: schema.bookings, orgName: schema.organizations.name })
    .from(schema.bookings)
    .leftJoin(schema.organizations, eq(schema.bookings.organizationId, schema.organizations.id))
    .where(
      and(
        lt(schema.bookings.startsAt, rangeEnd),
        gt(schema.bookings.endsAt, rangeStart),
        inArray(schema.bookings.status, statuses),
        orgId ? eq(schema.bookings.organizationId, orgId) : undefined,
        facilityIds ? inArray(schema.bookings.facilityId, facilityIds) : undefined
      )
    );

  const items: {
    id: string;
    date: string;
    from: string;
    to: string;
    hours: number;
    facilityId: string;
    facility: string;
    org: string;
    title: string;
    status: string;
    season: boolean;
    partial: boolean;
  }[] = [];
  let cancelledCount = 0;
  let cancelledHours = 0;

  for (const { b, orgName } of rows) {
    if (q) {
      const hay = `${b.title} ${orgName ?? ""} ${b.contactName ?? ""}`.toLowerCase();
      if (!q.split(/\s+/).every((t) => hay.includes(t))) continue;
    }
    const s = toMin(b.startsAt);
    const e = toMin(b.endsAt);
    if (Number.isNaN(s) || Number.isNaN(e) || e <= s) continue;
    const cs = Math.max(s, rangeStartMin);
    const ce = Math.min(e, rangeEndMin);
    const hours = (ce - cs) / 60;
    if (hours <= 0) continue;
    if (b.status === "aflyst") {
      cancelledCount++;
      cancelledHours += hours;
      continue;
    }
    items.push({
      id: b.id,
      date: b.startsAt.slice(0, 10),
      from: b.startsAt.slice(11, 16),
      to: b.endsAt.slice(11, 16),
      hours: round2(hours),
      facilityId: b.facilityId,
      facility: facById.get(b.facilityId)?.name ?? "Ukendt",
      org: orgName ?? "",
      title: b.title,
      status: b.status,
      season: !!b.seasonGroupId,
      partial: cs !== s || ce !== e,
    });
  }
  items.sort((a, b) => a.date.localeCompare(b.date) || a.from.localeCompare(b.from) || a.facility.localeCompare(b.facility, "da"));

  const group = (key: (i: (typeof items)[number]) => string) => {
    const m = new Map<string, { name: string; hours: number; count: number }>();
    for (const i of items) {
      const k = key(i);
      const cur = m.get(k) ?? { name: k, hours: 0, count: 0 };
      cur.hours += i.hours;
      cur.count += 1;
      m.set(k, cur);
    }
    return Array.from(m.values()).map((g) => ({ ...g, hours: round2(g.hours) }));
  };

  return NextResponse.json({
    from,
    to,
    items,
    totalHours: round2(items.reduce((s, i) => s + i.hours, 0)),
    count: items.length,
    byFacility: group((i) => i.facility).sort((a, b) => b.hours - a.hours),
    byMonth: group((i) => i.date.slice(0, 7)).sort((a, b) => a.name.localeCompare(b.name)),
    byOrg: group((i) => i.org || "(ingen forening)").sort((a, b) => b.hours - a.hours),
    cancelled: { count: cancelledCount, hours: round2(cancelledHours) },
    includesPending: includePending,
  });
}
