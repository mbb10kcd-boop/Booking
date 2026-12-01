import { NextRequest, NextResponse } from "next/server";
import { isValidDate, loadOverview } from "@/lib/oversigt";
import { localISODate } from "@/lib/date";

export const dynamic = "force-dynamic";

/** Offentlig dagsoversigt som JSON: GET /api/public/oversigt?dato=YYYY-MM-DD (standard: i dag). */
export async function GET(req: NextRequest) {
  const raw = req.nextUrl.searchParams.get("dato");
  const date = raw ?? localISODate();
  if (!isValidDate(date)) return NextResponse.json({ error: "Ugyldig dato" }, { status: 400 });
  const year = Number(date.slice(0, 4));
  const thisYear = new Date().getFullYear();
  if (year < thisYear - 2 || year > thisYear + 3) return NextResponse.json({ error: "Dato uden for intervallet" }, { status: 400 });
  const overview = await loadOverview(date);
  return NextResponse.json(overview, { headers: { "Cache-Control": "no-store" } });
}
