"use client";

import { useState } from "react";
import { EmailListInput } from "@/components/EmailListInput";
import { OrganizationBroadcast } from "@/components/OrganizationBroadcast";
import { splitEmails } from "@/lib/emails";
import Link from "next/link";
import type { OrganizationDTO } from "@/lib/clientTypes";

const STATUS_LABELS: Record<OrganizationDTO["status"], string> = {
  godkendt: "Godkendt",
  afventer_godkendelse: "Afventer godkendelse",
  afvist: "Afvist",
};

const STATUS_CLASSES: Record<OrganizationDTO["status"], string> = {
  godkendt: "bg-emerald-50 text-emerald-700 border-emerald-200",
  afventer_godkendelse: "bg-amber-50 text-amber-700 border-amber-200",
  afvist: "bg-slate-100 text-slate-500 border-slate-200",
};

export function OrganizationsClient({ initialOrganizations }: { initialOrganizations: OrganizationDTO[] }) {
  const [organizations, setOrganizations] = useState(initialOrganizations);
  const [showForm, setShowForm] = useState(false);
  const [decidingId, setDecidingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [cvr, setCvr] = useState("");
  const [contactName, setContactName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [emailKey, setEmailKey] = useState(0);
  const [createError, setCreateError] = useState<string | null>(null);
  const [contactPhone, setContactPhone] = useState("");
  const [saving, setSaving] = useState(false);

  async function refresh() {
    const res = await fetch("/api/organizations");
    setOrganizations(await res.json());
  }

  async function decide(id: string, status: "godkendt" | "afvist") {
    setDecidingId(id);
    await fetch(`/api/organizations/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    setDecidingId(null);
    refresh();
  }

  async function create() {
    if (!name.trim()) return;
    setSaving(true);
    setCreateError(null);
    const res = await fetch("/api/organizations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, cvr, contactName, contactEmail, contactPhone }),
    });
    setSaving(false);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setCreateError(data.error ?? "Kunne ikke oprette foreningen");
      return;
    }
    setEmailKey((k) => k + 1);
    setName("");
    setCvr("");
    setContactName("");
    setContactEmail("");
    setContactPhone("");
    setShowForm(false);
    refresh();
  }

  // Foreninger der faktisk bruges (godkendte, ikke arkiverede, ikke interne) uden nogen mailadresse.
  const hasNoMail = (o: OrganizationDTO) => splitEmails(o.contactEmail).length === 0;
  const noMail = organizations.filter((o) => o.status === "godkendt" && !o.archived && !o.internal && hasNoMail(o)).length;
  const pending = organizations.filter((o) => o.status === "afventer_godkendelse");
  const rest = organizations.filter((o) => o.status !== "afventer_godkendelse");

  return (
    <div className="p-4 md:p-8 max-w-4xl">
      {noMail > 0 && (
        <div className="mb-3 text-sm text-amber-700">
          <span className="text-amber-400">★</span> {noMail} {noMail === 1 ? "forening mangler" : "foreninger mangler"} en mailadresse, så de ikke får besked
          om aflysninger og flytninger.
        </div>
      )}
      <div className="flex flex-wrap justify-end gap-2 mb-4">
        {!showForm && <OrganizationBroadcast organizations={organizations} variant="login" />}
        {!showForm && <OrganizationBroadcast organizations={organizations} />}
        <button onClick={() => setShowForm((s) => !s)} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700">
          {showForm ? "Luk" : "+ Ny forening"}
        </button>
      </div>

      {showForm && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 mb-6 space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Navn</label>
              <input value={name} onChange={(e) => setName(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">CVR</label>
              <input value={cvr} onChange={(e) => setCvr(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Kontaktperson</label>
              <input value={contactName} onChange={(e) => setContactName(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Telefon</label>
              <input value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div className="col-span-2">
              <label className="block text-sm font-medium text-slate-700 mb-1">E-mail</label>
              <EmailListInput key={emailKey} value={contactEmail} onChange={setContactEmail} />
            </div>
          </div>
          {createError && <div className="mb-2 text-sm text-red-600">{createError}</div>}
          <button onClick={create} disabled={saving} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">
            {saving ? "Opretter..." : "Opret forening"}
          </button>
        </div>
      )}

      {pending.length > 0 && (
        <div className="mb-6">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-amber-600 mb-3">
            Afventer godkendelse ({pending.length})
          </h2>
          <div className="rounded-2xl border border-amber-200 bg-amber-50/40 divide-y divide-amber-100">
            {pending.map((o) => (
              <div key={o.id} className="flex items-center justify-between px-4 py-3">
                <div>
                  <div className="font-medium text-slate-900">{o.name}</div>
                  <div className="text-xs text-slate-500">
                    {o.contactName}
                    {o.contactEmail ? ` · ${o.contactEmail}` : ""}
                    {o.contactPhone ? ` · ${o.contactPhone}` : ""}
                  </div>
                  <div className="text-xs text-slate-400">Oprettet via foreningsportalen</div>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => decide(o.id, "afvist")}
                    disabled={decidingId === o.id}
                    className="rounded-lg border border-red-200 text-red-600 px-3 py-1.5 text-xs font-medium hover:bg-red-50 disabled:opacity-50"
                  >
                    Afvis
                  </button>
                  <button
                    onClick={() => decide(o.id, "godkendt")}
                    disabled={decidingId === o.id}
                    className="rounded-lg bg-emerald-600 text-white px-3 py-1.5 text-xs font-medium hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {decidingId === o.id ? "Godkender..." : "Godkend"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100">
        {rest.map((o) => (
          <Link
            key={o.id}
            href={`/foreninger/${o.id}`}
            className={`relative flex items-center justify-between px-4 py-3 hover:bg-slate-50 ${o.archived ? "opacity-60" : ""}`}
          >
            {hasNoMail(o) && o.status === "godkendt" && !o.archived && !o.internal && (
              <span
                className="absolute top-1 right-2 text-base leading-none text-amber-400"
                title="Ingen mailadresse registreret - foreningen får ikke besked om aflysninger og flytninger"
                aria-label="Mangler mailadresse"
              >
                ★
              </span>
            )}
            <div>
              <div className="font-medium text-slate-900">
                {o.name}
                {o.archived && <span className="ml-2 text-xs font-normal text-slate-400">(arkiveret)</span>}
              </div>
              <div className="text-xs text-slate-500">{o.contactName}{o.contactEmail ? ` · ${o.contactEmail}` : ""}</div>
            </div>
            <div className="flex items-center gap-3">
              {o.status === "godkendt" && !o.archived && !o.internal && o.portalLogin === false && (
                <span className="text-xs px-2 py-0.5 rounded-full border bg-slate-100 text-slate-500 border-slate-200" title="Kan ikke logge ind i foreningsbookingen">
                  Ingen login
                </span>
              )}
              {o.status !== "godkendt" && (
                <span className={`text-xs px-2 py-0.5 rounded-full border ${STATUS_CLASSES[o.status]}`}>
                  {STATUS_LABELS[o.status]}
                </span>
              )}
              <span className="text-slate-300">&rarr;</span>
            </div>
          </Link>
        ))}
        {rest.length === 0 && <div className="px-4 py-8 text-center text-sm text-slate-400">Ingen foreninger endnu.</div>}
      </div>
    </div>
  );
}
