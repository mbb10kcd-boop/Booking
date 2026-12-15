import { db, schema } from "@/db";
import { desc, eq } from "drizzle-orm";
import { PageHeader } from "@/components/PageHeader";
import { isMailEnabled } from "@/lib/mailer";
import { NotifikationSoeg } from "@/components/NotifikationSoeg";

export const dynamic = "force-dynamic";

const TYPE_LABELS: Record<string, string> = {
  bekraeftelse: "Bekræftelse",
  aflysning: "Aflysning",
  aendring: "Ændring",
  paamindelse: "Påmindelse",
  betalingskvittering: "Betalingskvittering",
  adgangskode: "Adgangskode",
  konflikt: "Konflikt",
  afvisning: "Afvisning",
  kontrolgebyr: "Kontrolgebyr",
  foreningsmail: "Fællesmail",
};

/** "2026-12-10" -> ["2026-12-10", "10-12-2026", "10/12/2026", "10.12.2026"], så man kan søge på en dato i den form man plejer. */
function dateForms(value: string | null | undefined): string[] {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value ?? "");
  if (!m) return [];
  const [, y, mo, d] = m;
  return [`${y}-${mo}-${d}`, `${d}-${mo}-${y}`, `${d}/${mo}/${y}`, `${d}.${mo}.${y}`];
}

function fmtDate(value: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(value ?? "");
  if (!m) return "";
  return `${m[3]}-${m[2]}-${m[1]}${m[4] ? ` kl. ${m[4]}.${m[5]}` : ""}`;
}

const MAX_SHOWN = 200;

export default async function NotifikationerPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; type?: string }>;
}) {
  const { q = "", type = "" } = await searchParams;

  // Hver besked med den booking og forening den hører til, så man kan søge på foreningens navn og bookingens dato.
  const rows = await db
    .select({
      n: schema.notificationLog,
      bookingTitle: schema.bookings.title,
      bookingStartsAt: schema.bookings.startsAt,
      contactName: schema.bookings.contactName,
      orgName: schema.organizations.name,
    })
    .from(schema.notificationLog)
    .leftJoin(schema.bookings, eq(schema.notificationLog.bookingId, schema.bookings.id))
    .leftJoin(schema.organizations, eq(schema.bookings.organizationId, schema.organizations.id))
    .orderBy(desc(schema.notificationLog.sentAt));

  const tokens = q
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  const filtered = rows.filter((r) => {
    if (type && r.n.type !== type) return false;
    if (tokens.length === 0) return true;
    const hay = [
      r.orgName,
      r.bookingTitle,
      r.contactName,
      r.n.recipient,
      r.n.subject,
      r.n.body,
      TYPE_LABELS[r.n.type] ?? r.n.type,
      ...dateForms(r.n.sentAt),
      ...dateForms(r.bookingStartsAt),
    ]
      .filter(Boolean)
      .join("\n")
      .toLowerCase();
    return tokens.every((t) => hay.includes(t));
  });
  const shown = filtered.slice(0, MAX_SHOWN);
  const searching = tokens.length > 0 || !!type;

  return (
    <div>
      <PageHeader
        title="Genererede beskeder"
        subtitle={
          isMailEnabled()
            ? "Beskederne sendes som rigtig mail via Resend - status ses ved hver besked"
            : "Simuleret udsendelse - RESEND_API_KEY mangler, så der sendes ingen rigtige mails"
        }
      />
      <div className="p-4 md:p-8 max-w-3xl">
        <NotifikationSoeg
          initialQ={q}
          initialType={type}
          types={Object.entries(TYPE_LABELS).map(([value, label]) => ({ value, label }))}
        />
        <div className="text-xs text-slate-400 mb-3">
          {searching
            ? `${filtered.length} ${filtered.length === 1 ? "besked" : "beskeder"} matcher`
            : `${rows.length} beskeder i alt`}
          {filtered.length > MAX_SHOWN && ` - viser de ${MAX_SHOWN} nyeste, så indsnævr søgningen for at se flere`}
        </div>
        <div className="space-y-3">
          {shown.map(({ n, orgName, bookingTitle, bookingStartsAt }) => (
            <div key={n.id} className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                  {TYPE_LABELS[n.type] ?? n.type}
                </span>
                <span className="text-xs text-slate-400 text-right">
                  Til: {n.recipient ?? "ukendt"}
                  {n.deliveryStatus === "sendt" && <span className="ml-2 text-emerald-600">· sendt</span>}
                  {n.deliveryStatus === "fejlet" && (
                    <span className="ml-2 text-red-600">· fejlet{n.deliveryError ? ` (${n.deliveryError})` : ""}</span>
                  )}
                  {n.deliveryStatus === "simuleret" && <span className="ml-2">· ikke sendt (simuleret)</span>}
                </span>
              </div>
              {(orgName || bookingTitle || n.sentAt) && (
                <div className="text-xs text-slate-500 mb-1">
                  {orgName ?? bookingTitle}
                  {bookingStartsAt && <> · booking {fmtDate(bookingStartsAt)}</>}
                  {n.sentAt && <> · sendt {fmtDate(n.sentAt)}</>}
                </div>
              )}
              {n.subject && <div className="font-medium text-slate-800 text-sm mb-1">{n.subject}</div>}
              <pre className="whitespace-pre-wrap text-sm text-slate-600 font-sans">{n.body}</pre>
            </div>
          ))}
          {shown.length === 0 && (
            <div className="rounded-2xl border border-dashed border-slate-200 p-10 text-center text-slate-400">
              {searching ? "Ingen beskeder matcher søgningen." : "Ingen beskeder genereret endnu."}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
