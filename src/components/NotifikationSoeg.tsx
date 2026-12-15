"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";

/**
 * Søgefelt på /notifikationer: søger i forening, mail, dato (fx 10-12-2026,
 * 10/12 eller 2026-12-10), emne og tekst. Opdaterer adressen (?q=...&type=...)
 * mens man skriver, så resultatet kan deles og overlever en genindlæsning.
 */
export function NotifikationSoeg({
  initialQ,
  initialType,
  types,
}: {
  initialQ: string;
  initialType: string;
  types: { value: string; label: string }[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [q, setQ] = useState(initialQ);
  const [type, setType] = useState(initialType);
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const t = setTimeout(() => {
      const params = new URLSearchParams();
      if (q.trim()) params.set("q", q.trim());
      if (type) params.set("type", type);
      const qs = params.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname);
    }, 300);
    return () => clearTimeout(t);
  }, [q, type, pathname, router]);

  return (
    <form
      onSubmit={(e) => e.preventDefault()}
      className="flex flex-col sm:flex-row gap-2 mb-4"
      role="search"
    >
      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Søg på forening, mailadresse eller dato (fx 10-12-2026)"
        aria-label="Søg i beskeder"
        className="flex-1 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm"
      />
      <select
        value={type}
        onChange={(e) => setType(e.target.value)}
        aria-label="Type"
        className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm"
      >
        <option value="">Alle typer</option>
        {types.map((t) => (
          <option key={t.value} value={t.value}>
            {t.label}
          </option>
        ))}
      </select>
      {(q || type) && (
        <button
          type="button"
          onClick={() => {
            setQ("");
            setType("");
          }}
          className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-600 hover:bg-slate-50"
        >
          Ryd
        </button>
      )}
    </form>
  );
}
