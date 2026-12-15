/**
 * Lysniveauer i hallerne (styres via CTS, se /api/cts/status). Hver booking har
 * et niveau; ingen værdi (null) betyder hallens standardniveau.
 *
 * Niveauerne er forskellige pr. hal:
 *   Opvisningshallen: 400 (standard), 700 og 1000 lux
 *   Træningshallen:   500 (standard) og 700 lux
 *
 * Ældre bookinger i Træningshallen kan have 400 (eller 1000) gemt. normalizeLightLevelForHall()
 * oversætter dem automatisk (400 -> 500, 1000 -> 700), så der ikke skal ændres i databasen.
 */
export type LightHall = "opvisning" | "traening";

export const LIGHT_LEVELS_BY_HALL: Record<LightHall, readonly number[]> = {
  opvisning: [400, 700, 1000],
  traening: [500, 700],
};
export const DEFAULT_LIGHT_BY_HALL: Record<LightHall, number> = { opvisning: 400, traening: 500 };

/** Alle niveauer der overhovedet kan gemmes (uanset hal). */
const ALL_LEVELS: readonly number[] = [400, 500, 700, 1000];

function toNumber(v: unknown): number {
  return typeof v === "string" ? Number(v) : (v as number);
}

/** Hvilken hal hører en facilitet (via dens rodnavn) til? Træningshallen har egne niveauer, alt andet følger Opvisningshallen. */
export function lightHallFromName(name: string): LightHall {
  return /trænings/i.test(name) ? "traening" : "opvisning";
}

/** Gør en vilkårlig værdi til et gyldigt gemt niveau (400/500/700/1000), ellers 400. Bruges af API'erne, der ikke kender hallen. */
export function normalizeLightLevel(v: unknown): number {
  const n = toNumber(v);
  return ALL_LEVELS.includes(n) ? n : 400;
}

/** Gør en værdi til et niveau, der findes i den pågældende hal (se øverst for oversættelsen af gamle værdier). */
export function normalizeLightLevelForHall(v: unknown, hall: LightHall): number {
  const n = toNumber(v);
  if (LIGHT_LEVELS_BY_HALL[hall].includes(n)) return n;
  if (hall === "traening") return Number.isFinite(n) && n >= 700 ? 700 : 500;
  return 400;
}

/** Niveauet der skal vises som mærke i kalenderen: kun når det afviger fra standard (400/500), ellers null. */
export function shownLightLevel(v: unknown): number | null {
  const n = toNumber(v);
  if (!n || n === 400 || n === 500) return null;
  return n;
}

type FacilityLike = { id: string; name: string; parentId: string | null };

/** Har faciliteten (eller dens hal) lysstyring? Gælder Opvisningshallen og Træningshallen (inkl. underfaciliteter). */
export function facilityHasLightControl(facilityId: string | undefined, facilities: FacilityLike[]): boolean {
  if (!facilityId) return false;
  let cur = facilities.find((f) => f.id === facilityId);
  for (let i = 0; i < 10 && cur?.parentId; i++) {
    const parent = facilities.find((f) => f.id === cur!.parentId);
    if (!parent) break;
    cur = parent;
  }
  return !!cur && /(opvisnings|trænings)hallen/i.test(cur.name);
}

/** Hvilken hals lysniveauer gælder for faciliteten? null hvis faciliteten ikke har lysstyring. */
export function lightHallOf(facilityId: string | undefined, facilities: FacilityLike[]): LightHall | null {
  if (!facilityHasLightControl(facilityId, facilities)) return null;
  let cur = facilities.find((f) => f.id === facilityId);
  for (let i = 0; i < 10 && cur?.parentId; i++) {
    const parent = facilities.find((f) => f.id === cur!.parentId);
    if (!parent) break;
    cur = parent;
  }
  return lightHallFromName(cur?.name ?? "");
}
