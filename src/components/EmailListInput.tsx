"use client";

import { useState } from "react";
import { splitEmails } from "@/lib/emails";

/**
 * Flere mailadresser til en forening: én række pr. adresse med "Tilføj
 * mailadresse". Værdien er en kommasepareret streng ("a@x.dk, b@y.dk"), som
 * gemmes i organizations.contactEmail (se src/lib/emails.ts).
 */
export function EmailListInput({
  value,
  onChange,
  inputClassName = "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm",
}: {
  value: string;
  onChange: (next: string) => void;
  inputClassName?: string;
}) {
  const [rows, setRows] = useState<string[]>(() => {
    const list = splitEmails(value);
    return list.length > 0 ? list : [""];
  });

  function update(next: string[]) {
    setRows(next);
    onChange(next.map((r) => r.trim()).filter(Boolean).join(", "));
  }

  return (
    <div className="space-y-2">
      {rows.map((row, i) => (
        <div key={i} className="flex gap-2">
          <input
            type="email"
            value={row}
            placeholder="navn@forening.dk"
            onChange={(e) => update(rows.map((r, j) => (j === i ? e.target.value : r)))}
            className={inputClassName}
          />
          {rows.length > 1 && (
            <button
              type="button"
              aria-label="Fjern mailadresse"
              onClick={() => update(rows.filter((_, j) => j !== i))}
              className="shrink-0 rounded-lg border border-slate-300 px-3 text-slate-500 hover:bg-slate-50"
            >
              ×
            </button>
          )}
        </div>
      ))}
      <button type="button" onClick={() => update([...rows, ""])} className="text-sm text-blue-600 hover:underline">
        + Tilføj mailadresse
      </button>
    </div>
  );
}
