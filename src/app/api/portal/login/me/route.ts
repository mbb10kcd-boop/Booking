import { NextRequest, NextResponse } from "next/server";
import { getPortalEmail, portalOrgsForEmail } from "@/lib/portalAuth";

/** Hvem er logget ind i foreningsportalen, og for hvilke foreninger? */
export async function GET(req: NextRequest) {
  const email = await getPortalEmail(req);
  if (!email) return NextResponse.json({ error: "Ikke logget ind" }, { status: 401 });
  const orgs = await portalOrgsForEmail(email);
  if (orgs.length === 0) return NextResponse.json({ error: "Ingen adgang" }, { status: 403 });
  return NextResponse.json({ email, organizations: orgs.map((o) => ({ id: o.id, name: o.name })) });
}
