"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { addDays, localISODate, nowLocalDateTimeString } from "@/lib/date";
import type { Overview, OverviewFacility, OverviewGroup } from "@/lib/oversigt";

type Tab = "alle" | "haller" | "moedelokaler";

const parseDate = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const mondayOf = (d: Date) => {
  const c = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  c.setDate(c.getDate() + (c.getDay() === 0 ? -6 : 1 - c.getDay()));
  return c;
};

export default function OversigtClient({
  initial,
  today: serverToday,
  fixedGroup,
  showTitle,
}: {
  initial: Overview;
  today: string;
  fixedGroup: "haller" | "moedelokaler" | null;
  showTitle: boolean;
}) {
  const [date, setDate] = useState(initial.date);
  const [data, setData] = useState<Overview>(initial);
  const [today, setToday] = useState(serverToday);
  const [now, setNow] = useState(() => nowLocalDateTimeString());
  const [tab, setTab] = useState<Tab>(fixedGroup ?? "alle");
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const reqId = useRef(0);

  const load = useCallback(async (d: string, quiet = false) => {
    const id = ++reqId.current;
    if (!quiet) setLoading(true);
    try {
      const res = await fetch(`/api/public/oversigt?dato=${d}`, { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      const json = (await res.json()) as Overview;
      if (id === reqId.current) {
        setData(json);
        setFailed(false);
      }
    } catch {
      if (id === reqId.current) setFailed(true);
    } finally {
      if (id === reqId.current) setLoading(false);
    }
  }, []);

  // Skift dato: hent ny dag (den første dag kommer færdig fra serveren).
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    load(date);
  }, [date, load]);

  // Ur + automatisk opdatering hvert minut, så "nu"-markeringen og nye bookinger følger med.
  useEffect(() => {
    const t = setInterval(() => {
      setNow(nowLocalDateTimeString());
      setToday(localISODate());
      load(date, true);
    }, 60_000);
    return () => clearInterval(t);
  }, [date, load]);

  const goto = (d: string) => setDate(d);
  const shift = (days: number) => setDate(localISODate(addDays(parseDate(date), days)));
  const monday = mondayOf(parseDate(date));
  const week = Array.from({ length: 7 }, (_, i) => localISODate(addDays(monday, i)));
  const label = parseDate(date).toLocaleDateString("da-DK", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const weekNo = (() => {
    const t = new Date(Date.UTC(parseDate(date).getFullYear(), parseDate(date).getMonth(), parseDate(date).getDate()));
    t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
    const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
    return Math.ceil(((t.getTime() - y0.getTime()) / 86400000 + 1) / 7);
  })();

  const groups = data.groups.filter((g) => tab === "alle" || g.key === tab);
  const title = fixedGroup === "haller" ? "Det sker i hallerne" : fixedGroup === "moedelokaler" ? "Det sker i mødelokaler og klatrevæg" : "Det sker i hallerne";

  const btnBase =
    "inline-flex h-11 min-w-11 items-center justify-center rounded-xl border px-3 text-base font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600";
  const btn = `${btnBase} border-slate-300 bg-white text-slate-700 hover:bg-slate-50`;
  const btnOn = `${btnBase} border-blue-600 bg-blue-600 text-white`;

  return (
    <div className="min-h-screen bg-white px-3 py-4 text-slate-900 sm:px-5">
      <div className="mx-auto max-w-6xl">
        {showTitle && <h1 className="mb-3 text-2xl font-bold sm:text-3xl">{title}</h1>}

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={btn} onClick={() => shift(-1)} aria-label="Forrige dag">
            ‹
          </button>
          <button type="button" className={btn} onClick={() => shift(1)} aria-label="Næste dag">
            ›
          </button>
          <button
            type="button"
            className={date === today ? btnOn : btn}
            onClick={() => goto(today)}
          >
            I dag
          </button>
          <input
            type="date"
            value={date}
            onChange={(e) => e.target.value && goto(e.target.value)}
            aria-label="Vælg dato"
            title="Hop direkte til en dato"
            className="h-11 rounded-xl border border-slate-300 bg-white px-3 text-base text-slate-700"
          />
          {loading && <span className="text-sm text-slate-500" role="status">Henter …</span>}
        </div>

        <div className="mt-3 flex items-baseline justify-between gap-3">
          <h2 className="text-xl font-bold first-letter:uppercase sm:text-2xl" aria-live="polite">
            {label}
          </h2>
          <span className="shrink-0 text-sm text-slate-500">Uge {weekNo}</span>
        </div>

        <div className="mt-3" role="group" aria-label="Ugens dage">
          <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
            {week.map((d) => {
              const dt = parseDate(d);
              const active = d === date;
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => goto(d)}
                  aria-pressed={active}
                  aria-label={dt.toLocaleDateString("da-DK", { weekday: "long", day: "numeric", month: "long" })}
                  className={`flex min-h-14 flex-col items-center justify-center rounded-xl border px-1 py-1.5 text-center leading-tight ${
                    active ? "border-blue-600 bg-blue-600 text-white" : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  <span className="text-xs uppercase tracking-wide">{dt.toLocaleDateString("da-DK", { weekday: "short" }).replace(".", "")}</span>
                  <span className="text-lg font-bold">{dt.getDate()}</span>
                  {d === today && <span className={`mt-0.5 h-1.5 w-1.5 rounded-full ${active ? "bg-white" : "bg-blue-600"}`} aria-label="i dag" />}
                </button>
              );
            })}
          </div>
        </div>

        {!fixedGroup && (
          <div className="mt-4 flex flex-wrap gap-2" role="tablist" aria-label="Vis">
            {(
              [
                ["alle", "Alle"],
                ["haller", "Hallerne"],
                ["moedelokaler", "Mødelokaler og klatrevæg"],
              ] as [Tab, string][]
            ).map(([k, l]) => (
              <button
                key={k}
                role="tab"
                aria-selected={tab === k}
                type="button"
                onClick={() => setTab(k)}
                className={`h-10 rounded-full border px-4 text-sm font-semibold ${
                  tab === k ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                {l}
              </button>
            ))}
          </div>
        )}

        {failed && (
          <p className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800" role="alert">
            Kunne ikke hente de nyeste bookinger lige nu – prøver igen om lidt.
          </p>
        )}

        <div className={`mt-5 space-y-8 transition-opacity ${loading ? "opacity-60" : ""}`}>
          {groups.map((g) => (
            <GroupSection key={g.key} group={g} heading={tab === "alle" && !fixedGroup} now={now} isToday={date === today} />
          ))}
        </div>

        <p className="mt-8 text-xs text-slate-500">Oversigten opdateres automatisk fra bookingsystemet.</p>
      </div>
    </div>
  );
}

function GroupSection({ group, heading, now, isToday }: { group: OverviewGroup; heading: boolean; now: string; isToday: boolean }) {
  const shown = group.facilities.filter((f) => group.alwaysShow || f.bookings.length > 0);
  const hidden = group.facilities.filter((f) => !shown.includes(f));
  return (
    <section>
      {heading && <h3 className="mb-3 text-lg font-bold text-slate-700 sm:text-xl">{group.label}</h3>}
      {shown.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-300 px-4 py-6 text-slate-600">Ingen bookinger denne dag.</p>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {shown.map((f) => (
            <FacilityCard key={f.id} facility={f} now={now} isToday={isToday} />
          ))}
        </div>
      )}
      {hidden.length > 0 && shown.length > 0 && (
        <p className="mt-3 text-sm text-slate-500">Ingen bookinger: {hidden.map((f) => f.name).join(", ")}</p>
      )}
    </section>
  );
}

function FacilityCard({ facility, now, isToday }: { facility: OverviewFacility; now: string; isToday: boolean }) {
  return (
    <article className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="h-1.5" style={{ backgroundColor: facility.color }} aria-hidden="true" />
      <h4 className="px-4 pb-2 pt-3 text-xl font-bold uppercase leading-tight tracking-wide sm:text-2xl">{facility.name}</h4>
      {facility.bookings.length === 0 ? (
        <p className="px-4 pb-4 text-base text-slate-500">Ingen bookinger</p>
      ) : (
        <ul className="px-2 pb-3">
          {facility.bookings.map((b) => {
            const live = isToday && b.startsAt <= now && now < b.endsAt;
            return (
              <li
                key={b.id}
                className={`mx-1 mb-1.5 flex items-start gap-3 rounded-xl px-3 py-2.5 text-base leading-snug ${live ? "bg-blue-600 text-white" : "bg-slate-100"}`}
              >
                <span className="w-[7.5rem] shrink-0 whitespace-nowrap font-mono font-semibold tabular-nums">{b.timeLabel}</span>
                <span className="min-w-0 flex-1 break-words font-medium">
                  {b.title}
                  {b.important && <span className="ml-2 rounded bg-amber-200 px-1.5 py-0.5 text-xs font-bold text-amber-900">KAMP</span>}
                </span>
                {live && <span className="shrink-0 rounded-full bg-white/20 px-2 py-0.5 text-xs font-bold uppercase">Nu</span>}
              </li>
            );
          })}
        </ul>
      )}
    </article>
  );
}
