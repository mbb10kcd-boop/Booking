"use client";

import { useMemo, useState } from "react";
import type { OrganizationDTO } from "@/lib/clientTypes";
import { splitEmails } from "@/lib/emails";

const DEFAULT_SUBJECT = "Kontaktoplysninger for {FORENING}";
const DEFAULT_BODY = `Hej

Vi skriver, fordi vi har registreret, at du er kontaktperson for foreningen {FORENING}.

Hvis der er sket ændringer, og der skal registreres en ny kontaktperson eller en ekstra mail, må du meget gerne kontakte os ved at svare på denne mail.

Venlig hilsen
Djurslands Bank GRENAA ARENA`;

const LOGIN_SUBJECT = "Nu skal I logge ind, når I booker for {FORENING}";
const LOGIN_BODY = `Hej {KONTAKTPERSON}

Fra nu af skal I logge ind, når I booker haltid, ser jeres bookinger eller anmoder om aflysning eller flytning for {FORENING} i vores bookingsystem. Det gør vi, så kun foreningens egne kontaktpersoner kan ændre i jeres tider.

Sådan gør I:
1. Gå ind på https://booking.grenaaic.dk/book/forening
2. Skriv den mailadresse, som denne mail er sendt til.
3. Straks efter får I en kode på 6 cifre på mail. Skriv den på siden, så er I inde.

Der er ingen adgangskode at huske. Koden skal bruges hver gang I logger ind, og login gælder i 14 dage på samme enhed.

Alle mailadresser, vi har registreret på foreningen, kan logge ind. Hvis flere i foreningen skal have adgang, eller hvis mailadressen skal ændres, så svar blot på denne mail.

Venlig hilsen
Djurslands Bank GRENAA ARENA`;

const CHUNK = 8;

/**
 * Fællesmail til alle foreninger ("meld ind hvis en kontaktperson eller mail skal ændres").
 * Modtagere: godkendte, ikke-arkiverede foreninger med mindst én mailadresse. Man kan fravælge
 * enkelte, sende en prøvemail til sig selv først, og skal bekræfte før noget sendes.
 */
export function OrganizationBroadcast({
  organizations,
  variant = "kontakt",
}: {
  organizations: OrganizationDTO[];
  variant?: "kontakt" | "login";
}) {
  const isLogin = variant === "login";
  const eligible = useMemo(
    () =>
      organizations.filter(
        (o) =>
          o.status === "godkendt" &&
          !o.archived &&
          !o.internal &&
          (!isLogin || (o.portalLogin !== false && !o.name.startsWith("ZZ"))) &&
          splitEmails(o.contactEmail).length > 0,
      ),
    [organizations, isLogin],
  );
  const missing = useMemo(
    () =>
      organizations.filter(
        (o) =>
          o.status === "godkendt" &&
          !o.archived &&
          !o.internal &&
          (!isLogin || (o.portalLogin !== false && !o.name.startsWith("ZZ"))) &&
          splitEmails(o.contactEmail).length === 0,
      ),
    [organizations, isLogin],
  );
  const [open, setOpen] = useState(false);
  const [subject, setSubject] = useState(isLogin ? LOGIN_SUBJECT : DEFAULT_SUBJECT);
  const [text, setText] = useState(isLogin ? LOGIN_BODY : DEFAULT_BODY);
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [showList, setShowList] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  const recipients = eligible.filter((o) => !excluded.has(o.id));

  function toggle(id: string) {
    setExcluded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function sendTest() {
    setBusy(true);
    setResult(null);
    const res = await fetch("/api/organizations/faellesmail", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ subject, body: text, testTo: "" }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    setResult(
      res.ok
        ? { ok: true, text: `Prøvemail sendt til ${data.testSentTo}. Den viser "Eksempelforening" som forening.` }
        : { ok: false, text: data.error ?? "Prøvemailen kunne ikke sendes" },
    );
  }

  async function sendAll() {
    if (recipients.length === 0) return;
    if (
      !window.confirm(
        `Send mailen til ${recipients.length} foreninger? Den kan ikke fortrydes. Tip: send en prøvemail til dig selv først.`,
      )
    )
      return;
    setBusy(true);
    setResult(null);
    let sent = 0;
    const skipped: string[] = [];
    try {
      for (let i = 0; i < recipients.length; i += CHUNK) {
        const ids = recipients.slice(i, i + CHUNK).map((o) => o.id);
        setProgress(`Sender... ${Math.min(i, recipients.length)} af ${recipients.length}`);
        const res = await fetch("/api/organizations/faellesmail", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ subject, body: text, orgIds: ids }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setResult({
            ok: false,
            text: `Stoppede efter ${sent} foreninger: ${data.error ?? "ukendt fejl"}. De første ${sent} har fået mailen - send ikke igen til dem.`,
          });
          setBusy(false);
          setProgress(null);
          return;
        }
        sent += data.sent ?? 0;
        skipped.push(...(data.skipped ?? []));
      }
      setResult({
        ok: true,
        text:
          `Mailen er sendt til ${sent} foreninger.` +
          (skipped.length > 0 ? ` Sprunget over (ingen mail eller ikke godkendt): ${skipped.join(", ")}.` : "") +
          " Du kan se dem under Beskeder.",
      });
    } catch {
      setResult({ ok: false, text: `Netværksfejl efter ${sent} foreninger - tjek Beskeder, før du sender igen.` });
    }
    setBusy(false);
    setProgress(null);
  }

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
      >
        {isLogin ? "Invitér til login" : "Send fællesmail"}
      </button>
    );
  }

  return (
    <div className="w-full rounded-2xl border border-slate-200 bg-white p-5 mb-2 space-y-3 text-sm">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold text-slate-900">
          {isLogin ? "Invitation til foreningslogin" : "Fællesmail til foreninger"}
        </h2>
        <button onClick={() => setOpen(false)} disabled={busy} className="text-slate-500 hover:text-slate-700">
          Luk
        </button>
      </div>
      <div>
        <label className="block text-slate-600 mb-1">Emne</label>
        <input
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          className="w-full rounded-lg border border-slate-300 px-3 py-2"
        />
      </div>
      <div>
        <label className="block text-slate-600 mb-1">Tekst</label>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={isLogin ? 20 : 11}
          className="w-full rounded-lg border border-slate-300 px-3 py-2"
        />
        <p className="mt-1 text-xs text-slate-400">
          {"{FORENING}"} erstattes med foreningens navn, og {"{KONTAKTPERSON}"} med kontaktpersonens navn. Svar på mailen går
          til jeres svaradresse.
        </p>
      </div>
      <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2">
        <div className="flex items-center justify-between gap-2">
          <span>
            Sendes til <strong>{recipients.length}</strong> foreninger (alle deres mailadresser).
            {missing.length > 0 && (
              <span className="text-amber-700"> {missing.length} har ingen mail og springes over (markeret med ★).</span>
            )}
          </span>
          <button onClick={() => setShowList((s) => !s)} className="text-blue-600 hover:underline shrink-0">
            {showList ? "Skjul liste" : "Vælg modtagere"}
          </button>
        </div>
        {showList && (
          <div className="mt-2 max-h-60 overflow-auto divide-y divide-slate-100 bg-white rounded-lg border border-slate-200">
            {eligible.map((o) => (
              <label key={o.id} className="flex items-center gap-2 px-3 py-1.5">
                <input type="checkbox" checked={!excluded.has(o.id)} onChange={() => toggle(o.id)} />
                <span className="flex-1">{o.name}</span>
                <span className="text-xs text-slate-400">{splitEmails(o.contactEmail).join(", ")}</span>
              </label>
            ))}
          </div>
        )}
      </div>
      {result && <div className={result.ok ? "text-emerald-700" : "text-red-600"}>{result.text}</div>}
      {progress && <div className="text-slate-500">{progress}</div>}
      <div className="flex flex-wrap gap-2">
        <button
          onClick={sendTest}
          disabled={busy || !subject.trim() || !text.trim()}
          className="rounded-lg border border-slate-300 px-4 py-2 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
        >
          Send prøvemail til mig selv
        </button>
        <button
          onClick={sendAll}
          disabled={busy || recipients.length === 0 || !subject.trim() || !text.trim()}
          className="rounded-lg bg-blue-600 px-4 py-2 font-medium text-white hover:bg-blue-700 disabled:opacity-40"
        >
          {busy ? "Sender..." : `Send til ${recipients.length} foreninger`}
        </button>
      </div>
    </div>
  );
}
