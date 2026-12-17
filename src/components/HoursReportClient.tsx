"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { BOOKING_STATUS_LABELS } from "@/lib/statusLabels";

interface Org {
  id: string;
  name: string;
  archived: boolean;
}
interface Fac {
  id: string;
  name: string;
  parentId: string | null;
}
interface Item {
  id: string;
  date: string;
  from: string;
  to: string;
  hours: number;
  facility: string;
  org: string;
  title: string;
  status: string;
  season: boolean;
  partial: boolean;
}
interface Group {
  name: string;
  hours: number;
  count: number;
}
interface Report {
  from: string;
  to: string;
  items: Item[];
  totalHours: number;
  count: number;
  byFacility: Group[];
  byMonth: Group[];
  byOrg: Group[];
  cancelled: { count: number; hours: number };
  includesPending: boolean;
}

const WEEKDAYS = ["søn", "man", "tirs", "ons", "tors", "fre", "lør"];
const MONTHS = ["januar", "februar", "marts", "april", "maj", "juni", "juli", "august", "september", "oktober", "november", "december"];

function iso(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function fmtDate(s: string): string {
  return `${s.slice(8, 10)}-${s.slice(5, 7)}-${s.slice(0, 4)}`;
}
function weekday(s: string): string {
  return WEEKDAYS[new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)).getDay()];
}
/** 1.5 -> "1,5". Højst 2 decimaler, ingen overflødige nuller. */
function fmtHours(h: number): string {
  return (Math.round(h * 100) / 100).toLocaleString("da-DK", { maximumFractionDigits: 2 });
}
function monthLabel(ym: string): string {
  return `${MONTHS[+ym.slice(5, 7) - 1]} ${ym.slice(0, 4)}`;
}
function csvCell(v: string | number): string {
  const s = String(v);
  return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function HoursReportClient({ organizations, facilities }: { organizations: Org[]; facilities: Fac[] }) {
  const today = new Date();
  const [from, setFrom] = useState(iso(new Date(today.getFullYear(), today.getMonth(), 1)));
  const [to, setTo] = useState(iso(new Date(today.getFullYear(), today.getMonth() + 1, 0)));
  const [orgId, setOrgId] = useState("");
  const [q, setQ] = useState("");
  const [facilityId, setFacilityId] = useState("");
  const [pending, setPending] = useState(false);
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const p = new URLSearchParams({ from, to });
      if (orgId) p.set("org", orgId);
      if (q.trim()) p.set("q", q.trim());
      if (facilityId) p.set("facility", facilityId);
      if (pending) p.set("pending", "1");
      const res = await fetch(`/api/reports/hours?${p.toString()}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Noget gik galt");
        setReport(null);
      } else {
        setReport(data);
      }
    } catch {
      setError("Kunne ikke hente timerne - tjek forbindelsen og prøv igen.");
    } finally {
      setLoading(false);
    }
  }, [from, to, orgId, q, facilityId, pending]);

  // Hent automatisk, når filtrene ændres (søgefeltet med lidt forsinkelse).
  useEffect(() => {
    const t = setTimeout(load, q ? 350 : 0);
    return () => clearTimeout(t);
  }, [load, q]);

  function setRange(a: Date, b: Date) {
    setFrom(iso(a));
    setTo(iso(b));
  }
  const y = today.getFullYear();
  const m = today.getMonth();
  const quarterStart = Math.floor(m / 3) * 3;
  const presets: { label: string; run: () => void }[] = [
    { label: "Denne måned", run: () => setRange(new Date(y, m, 1), new Date(y, m + 1, 0)) },
    { label: "Sidste måned", run: () => setRange(new Date(y, m - 1, 1), new Date(y, m, 0)) },
    { label: "Dette kvartal", run: () => setRange(new Date(y, quarterStart, 1), new Date(y, quarterStart + 3, 0)) },
    { label: "Sidste kvartal", run: () => setRange(new Date(y, quarterStart - 3, 1), new Date(y, quarterStart, 0)) },
    { label: "Dette år", run: () => setRange(new Date(y, 0, 1), new Date(y, 11, 31)) },
    { label: "Sidste år", run: () => setRange(new Date(y - 1, 0, 1), new Date(y - 1, 11, 31)) },
  ];

  const topFacilities = useMemo(() => facilities.filter((f) => !f.parentId), [facilities]);
  const childrenOf = (id: string) => facilities.filter((f) => f.parentId === id);
  const orgName = organizations.find((o) => o.id === orgId)?.name ?? "";

  function downloadCsv() {
    if (!report) return;
    const lines: string[] = [];
    lines.push(["Dato", "Ugedag", "Fra", "Til", "Timer", "Facilitet", "Forening", "Titel", "Status"].join(";"));
    for (const i of report.items) {
      lines.push(
        [
          fmtDate(i.date),
          weekday(i.date),
          i.from,
          i.to,
          fmtHours(i.hours),
          i.facility,
          i.org,
          i.title,
          BOOKING_STATUS_LABELS[i.status] ?? i.status,
        ]
          .map(csvCell)
          .join(";")
      );
    }
    lines.push("");
    lines.push(["I alt", "", "", "", fmtHours(report.totalHours), "", "", `${report.count} bookinger`, ""].map(csvCell).join(";"));
    lines.push("");
    lines.push(["Pr. facilitet"].map(csvCell).join(";"));
    for (const g of report.byFacility) lines.push(["", "", "", "", fmtHours(g.hours), g.name, "", `${g.count} bookinger`, ""].map(csvCell).join(";"));
    const name = `timeopgoerelse_${(orgName || q || "alle").toLowerCase().replace(/[^a-z0-9æøå]+/gi, "-").replace(/^-+|-+$/g, "")}_${report.from}_${report.to}.csv`;
    // BOM så Excel læser æ, ø og å rigtigt; semikolon og decimalkomma som dansk Excel forventer.
    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  const inputClass = "rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200";

  return (
    <div className="space-y-5 p-4 md:p-8">
      <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 print:hidden">
        <div className="grid gap-3 md:grid-cols-4">
          <label className="text-xs font-medium text-slate-500">
            Fra dato
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={`${inputClass} mt-1 block w-full`} />
          </label>
          <label className="text-xs font-medium text-slate-500">
            Til dato (inkl.)
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={`${inputClass} mt-1 block w-full`} />
          </label>
          <label className="text-xs font-medium text-slate-500">
            Forening
            <select value={orgId} onChange={(e) => setOrgId(e.target.value)} className={`${inputClass} mt-1 block w-full`}>
              <option value="">Alle foreninger</option>
              {organizations.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                  {o.archived ? " (arkiveret)" : ""}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-medium text-slate-500">
            Facilitet
            <select value={facilityId} onChange={(e) => setFacilityId(e.target.value)} className={`${inputClass} mt-1 block w-full`}>
              <option value="">Alle faciliteter</option>
              {topFacilities.map((f) => (
                <optgroup key={f.id} label={f.name}>
                  <option value={f.id}>{f.name}{childrenOf(f.id).length > 0 ? " (inkl. underfaciliteter)" : ""}</option>
                  {childrenOf(f.id).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
        </div>
        <div className="grid gap-3 md:grid-cols-[1fr_auto] md:items-end">
          <label className="text-xs font-medium text-slate-500">
            Søg i titel, forening eller kontaktperson (valgfrit - fx &quot;håndbold&quot;, hvis bookingerne ikke er knyttet til en forening)
            <input type="text" value={q} onChange={(e) => setQ(e.target.value)} placeholder="fx Norddjurs Håndbold" className={`${inputClass} mt-1 block w-full`} />
          </label>
          <label className="flex items-center gap-2 pb-2 text-sm text-slate-600">
            <input type="checkbox" checked={pending} onChange={(e) => setPending(e.target.checked)} />
            Tag også forespørgsler og afventende med
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          {presets.map((p) => (
            <button key={p.label} type="button" onClick={p.run} className="rounded-full border border-slate-300 px-3 py-1 text-xs text-slate-600 hover:bg-slate-50">
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {error && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}

      {report && (
        <>
          <div className="hidden print:block">
            <h2 className="text-lg font-semibold">Timeopgørelse {orgName || q || "alle foreninger"}</h2>
            <p className="text-sm">
              {fmtDate(report.from)} til {fmtDate(report.to)}
            </p>
          </div>
          <div className="grid gap-3 md:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-xs font-medium text-slate-500">Timer i alt</div>
              <div className="mt-1 text-3xl font-semibold text-slate-900">{fmtHours(report.totalHours)}</div>
              <div className="text-xs text-slate-400">
                {fmtDate(report.from)} - {fmtDate(report.to)}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-xs font-medium text-slate-500">Bookinger</div>
              <div className="mt-1 text-3xl font-semibold text-slate-900">{report.count}</div>
              <div className="text-xs text-slate-400">
                {report.includesPending ? "inkl. forespørgsler/afventende" : "reserveret, bekræftet og betalt"}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-xs font-medium text-slate-500">Aflyste (ikke talt med)</div>
              <div className="mt-1 text-3xl font-semibold text-slate-400">{report.cancelled.count}</div>
              <div className="text-xs text-slate-400">svarer til {fmtHours(report.cancelled.hours)} timer</div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <button type="button" onClick={downloadCsv} disabled={report.count === 0} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-40">
              Hent som Excel-fil (CSV)
            </button>
            <button type="button" onClick={() => window.print()} className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50">
              Udskriv / gem som PDF
            </button>
            {loading && <span className="text-sm text-slate-400">Opdaterer...</span>}
          </div>

          {report.count === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">Ingen bookinger i perioden med de valgte filtre.</div>
          ) : (
            <>
              <div className="grid gap-4 md:grid-cols-3">
                <SummaryTable title="Pr. facilitet" groups={report.byFacility} />
                <SummaryTable title="Pr. måned" groups={report.byMonth.map((g) => ({ ...g, name: monthLabel(g.name) }))} />
                {!orgId && <SummaryTable title="Pr. forening" groups={report.byOrg} />}
              </div>

              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-left text-xs text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Dato</th>
                      <th className="px-3 py-2">Tid</th>
                      <th className="px-3 py-2 text-right">Timer</th>
                      <th className="px-3 py-2">Facilitet</th>
                      <th className="px-3 py-2">Forening</th>
                      <th className="px-3 py-2">Titel</th>
                      <th className="px-3 py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {report.items.map((i) => (
                      <tr key={i.id}>
                        <td className="whitespace-nowrap px-3 py-1.5">
                          {weekday(i.date)} {fmtDate(i.date)}
                        </td>
                        <td className="whitespace-nowrap px-3 py-1.5">
                          {i.from}-{i.to}
                          {i.partial && <span title="Booking der løber ud over perioden - kun den del i perioden er talt med"> *</span>}
                        </td>
                        <td className="px-3 py-1.5 text-right tabular-nums">{fmtHours(i.hours)}</td>
                        <td className="px-3 py-1.5">{i.facility}</td>
                        <td className="px-3 py-1.5">{i.org}</td>
                        <td className="px-3 py-1.5">{i.title}</td>
                        <td className="px-3 py-1.5 text-slate-500">{BOOKING_STATUS_LABELS[i.status] ?? i.status}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="bg-slate-50 font-semibold">
                    <tr>
                      <td className="px-3 py-2" colSpan={2}>
                        I alt
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{fmtHours(report.totalHours)}</td>
                      <td className="px-3 py-2" colSpan={4}>
                        {report.count} bookinger
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}

function SummaryTable({ title, groups }: { title: string; groups: Group[] }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white">
      <div className="border-b border-slate-100 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-slate-400">{title}</div>
      <table className="w-full text-sm">
        <tbody className="divide-y divide-slate-100">
          {groups.map((g) => (
            <tr key={g.name}>
              <td className="px-4 py-1.5">{g.name}</td>
              <td className="px-2 py-1.5 text-right text-xs text-slate-400">{g.count} stk.</td>
              <td className="px-4 py-1.5 text-right font-medium tabular-nums">{fmtHours(g.hours)} t</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
