import { db, schema } from "@/db";
import { and, gt, lte, notInArray } from "drizzle-orm";
import { bookingOnDay, dayTimeLabel } from "@/lib/multiday";
import { DEFAULT_EXCLUDED_STATUSES } from "@/lib/ctsStatus";

/**
 * Offentlig dagsoversigt ("Det sker i hallerne") til hjemmesiden.
 *
 * Faciliteterne deles i to grupper ud fra navnet, så nye haller automatisk
 * lander under "Hallerne", og lokaler under "Mødelokaler og klatrevæg".
 * Svømmehallen ligger ikke i bookingsystemet og er derfor ikke med.
 *
 * Kun det, der må ses offentligt, sendes videre: ingen kontaktoplysninger,
 * koder eller noter. En privatpersons navn vises ikke (privatbookinger via
 * portalen vises som "Privat booking").
 */

export interface OverviewBooking {
  id: string;
  title: string;
  startsAt: string;
  endsAt: string;
  timeLabel: string;
  important: boolean;
}
export interface OverviewFacility {
  id: string;
  name: string;
  color: string;
  bookings: OverviewBooking[];
}
export interface OverviewGroup {
  key: "haller" | "moedelokaler";
  label: string;
  /** Hallerne vises altid (også når de er ledige); lokaler kun når de er booket. */
  alwaysShow: boolean;
  facilities: OverviewFacility[];
}
export interface Overview {
  date: string;
  groups: OverviewGroup[];
  generatedAt: string;
}

const ROOM_RE = /^(møde|klatrev|klubsekretariat|kantine)/i;

function publicTitle(
  b: { title: string; organizationId: string | null; source: string | null },
  facilityName: string,
  orgName: string | undefined
): string {
  if (!b.organizationId && b.source === "portal") return "Privat booking";
  let t = (b.title ?? "").trim();
  const prefix = `${facilityName} - `;
  if (t.toLowerCase().startsWith(prefix.toLowerCase())) t = t.slice(prefix.length).trim();
  return t || orgName || "Booket";
}

export function isValidDate(s: unknown): s is string {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

export async function loadOverview(date: string): Promise<Overview> {
  const [facilities, orgs, rows] = await Promise.all([
    db.select().from(schema.facilities),
    db.select({ id: schema.organizations.id, name: schema.organizations.name }).from(schema.organizations),
    db
      .select()
      .from(schema.bookings)
      .where(
        and(
          gt(schema.bookings.endsAt, `${date}T00:00:00`),
          lte(schema.bookings.startsAt, `${date}T23:59:59`),
          notInArray(schema.bookings.status, DEFAULT_EXCLUDED_STATUSES as ("aflyst" | "afvist")[])
        )
      ),
  ]);
  const orgName = new Map(orgs.map((o) => [o.id, o.name]));
  const visible = facilities
    .filter((f) => !f.archived && !f.hiddenFromInfoScreen)
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.name.localeCompare(b.name, "da"));

  const build = (f: (typeof visible)[number]): OverviewFacility => ({
    id: f.id,
    name: f.name,
    color: f.color ?? "#2563eb",
    bookings: rows
      .filter((b) => b.facilityId === f.id && bookingOnDay(b, date))
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt) || a.endsAt.localeCompare(b.endsAt))
      .map((b) => ({
        id: b.id,
        title: publicTitle(b, f.name, b.organizationId ? orgName.get(b.organizationId) : undefined),
        startsAt: b.startsAt,
        endsAt: b.endsAt,
        timeLabel: dayTimeLabel(b, date),
        important: !!b.important,
      })),
  });

  return {
    date,
    generatedAt: new Date().toISOString(),
    groups: [
      { key: "haller", label: "Hallerne", alwaysShow: true, facilities: visible.filter((f) => !ROOM_RE.test(f.name)).map(build) },
      { key: "moedelokaler", label: "Mødelokaler og klatrevæg", alwaysShow: false, facilities: visible.filter((f) => ROOM_RE.test(f.name)).map(build) },
    ],
  };
}
