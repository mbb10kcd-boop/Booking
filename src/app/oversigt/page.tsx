import type { Metadata } from "next";
import OversigtClient from "@/components/OversigtClient";
import { isValidDate, loadOverview } from "@/lib/oversigt";
import { localISODate } from "@/lib/date";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Det sker i hallerne - Djurslands Bank GRENAA ARENA", robots: { index: true } };

/**
 * Offentlig oversigt over dagens bookinger til hjemmesiden - ingen login, kan
 * indlejres som iframe og bladres dag for dag.
 *   /oversigt                        -> hallerne og lokaler, med faner
 *   /oversigt?gruppe=haller          -> kun hallerne (uden faner)
 *   /oversigt?gruppe=moedelokaler    -> kun mødelokaler og klatrevæg
 *   &titel=nej                       -> uden overskrift
 *   &dato=2026-12-24                 -> start på en bestemt dato
 */
export default async function OversigtPage({
  searchParams,
}: {
  searchParams: Promise<{ gruppe?: string; titel?: string; dato?: string }>;
}) {
  const { gruppe, titel, dato } = await searchParams;
  const today = localISODate();
  const date = isValidDate(dato) ? dato : today;
  const initial = await loadOverview(date);
  const fixed = gruppe === "haller" || gruppe === "moedelokaler" ? gruppe : null;
  return <OversigtClient initial={initial} today={today} fixedGroup={fixed} showTitle={titel !== "nej"} />;
}
