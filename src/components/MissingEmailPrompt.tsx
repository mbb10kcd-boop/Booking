"use client";

import { useCallback, useRef, useState } from "react";
import type { BookingDTO, OrganizationDTO } from "@/lib/clientTypes";
import { invalidEmails, splitEmails } from "@/lib/emails";
import { suggestOrgEmails } from "@/lib/orgSuggest";

/** Svar fra dialogen: aflys og send mail til `email`, aflys uden mail, eller fortryd helt. */
export type MissingEmailAnswer = { action: "send"; email: string } | { action: "skip" } | { action: "cancel" };

/** Har bookingen en modtager af aflysningsmailen? (Samme regler som serverens resolveNotificationRecipients.) */
export function bookingHasRecipient(booking: BookingDTO, organizations: OrganizationDTO[]): boolean {
  const org = booking.organizationId ? organizations.find((o) => o.id === booking.organizationId) : undefined;
  return [org?.contactEmail, booking.contactEmail, booking.extraEmail].some((v) => splitEmails(v).length > 0);
}

/**
 * Hook til "mailadresse mangler"-dialogen ved aflysning. Brug:
 *   const { askEmailIfMissing, emailDialog } = useMissingEmailPrompt(organizations);
 *   const ans = await askEmailIfMissing(booking, wholeSeason);   // "send" | "skip" | "cancel" (eller "has" = har allerede mail)
 *   ... og vis {emailDialog} et sted i JSX'en.
 */
export function useMissingEmailPrompt(organizations: OrganizationDTO[]) {
  const [state, setState] = useState<{ booking: BookingDTO; wholeSeason: boolean } | null>(null);
  const resolver = useRef<((a: MissingEmailAnswer) => void) | null>(null);

  const askEmailIfMissing = useCallback(
    (booking: BookingDTO, wholeSeason: boolean): Promise<MissingEmailAnswer | { action: "has" }> => {
      if (bookingHasRecipient(booking, organizations)) return Promise.resolve({ action: "has" });
      return new Promise((resolve) => {
        resolver.current = resolve;
        setState({ booking, wholeSeason });
      });
    },
    [organizations]
  );

  function answer(a: MissingEmailAnswer) {
    resolver.current?.(a);
    resolver.current = null;
    setState(null);
  }

  const emailDialog = state ? (
    <MissingEmailDialog
      key={state.booking.id}
      booking={state.booking}
      wholeSeason={state.wholeSeason}
      organizations={organizations}
      onAnswer={answer}
    />
  ) : null;

  return { askEmailIfMissing, emailDialog };
}

function MissingEmailDialog({
  booking,
  wholeSeason,
  organizations,
  onAnswer,
}: {
  booking: BookingDTO;
  wholeSeason: boolean;
  organizations: OrganizationDTO[];
  onAnswer: (a: MissingEmailAnswer) => void;
}) {
  const suggestions = suggestOrgEmails([booking.title, booking.contactName], organizations);
  const [value, setValue] = useState("");
  const [error, setError] = useState("");

  function send() {
    const list = splitEmails(value);
    if (list.length === 0) {
      setError("Skriv en mailadresse, eller vælg \"Aflys uden mail\".");
      return;
    }
    const bad = invalidEmails(value);
    if (bad.length > 0) {
      setError(`Det ser ikke ud til at være en gyldig mailadresse: ${bad.join(", ")}`);
      return;
    }
    onAnswer({ action: "send", email: list.join(", ") });
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/50 p-4">
      <div className="w-full max-w-md rounded-2xl bg-white shadow-xl">
        <div className="border-b border-slate-100 px-5 py-4">
          <h3 className="font-semibold text-slate-900">Der mangler en mailadresse</h3>
          <p className="mt-1 text-sm text-slate-600">
            &quot;{booking.title}&quot; har ingen mailadresse tilknyttet, så der sendes ingen aflysningsmail{wholeSeason ? " for sæsonen" : ""}.
            Skriv en adresse ind, hvis kontaktpersonen skal have besked.
          </p>
        </div>
        <div className="space-y-3 p-5 text-sm">
          {suggestions.length > 0 && (
            <div>
              <div className="mb-1.5 text-xs font-medium text-slate-500">Forslag fra foreninger med lignende navn</div>
              <div className="space-y-1.5">
                {suggestions.map((s) => (
                  <button
                    key={s.orgId}
                    type="button"
                    onClick={() => {
                      setValue(s.email);
                      setError("");
                    }}
                    className={`w-full rounded-lg border px-3 py-2 text-left transition ${
                      value === s.email ? "border-blue-400 bg-blue-50" : "border-slate-200 hover:border-blue-300 hover:bg-slate-50"
                    }`}
                  >
                    <div className="font-medium text-slate-800">{s.orgName}</div>
                    <div className="text-xs text-slate-500">{s.email}</div>
                  </button>
                ))}
              </div>
            </div>
          )}
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-500">Mailadresse</label>
            <input
              type="text"
              inputMode="email"
              autoFocus
              value={value}
              onChange={(e) => {
                setValue(e.target.value);
                setError("");
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") send();
              }}
              placeholder="navn@forening.dk (flere adskilles med komma)"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200"
            />
            {error && <div className="mt-1 text-xs text-red-600">{error}</div>}
            <div className="mt-1 text-xs text-slate-400">
              Adressen gemmes på bookingen{wholeSeason ? " (alle kommende forekomster i sæsonen)" : ""}.
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 px-5 py-3">
          <button type="button" onClick={() => onAnswer({ action: "cancel" })} className="rounded-lg px-3 py-2 text-sm text-slate-500 hover:text-slate-800">
            Fortryd
          </button>
          <button
            type="button"
            onClick={() => onAnswer({ action: "skip" })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
          >
            Aflys uden mail
          </button>
          <button type="button" onClick={send} className="rounded-lg bg-red-600 px-3 py-2 text-sm font-medium text-white hover:bg-red-700">
            Aflys og send mail
          </button>
        </div>
      </div>
    </div>
  );
}
