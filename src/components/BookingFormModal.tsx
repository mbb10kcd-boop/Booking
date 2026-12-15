"use client";

import { useState } from "react";
import type { BookingDTO, FacilityDTO, OrganizationDTO } from "@/lib/clientTypes";
import { formatDaDate, formatDaTime } from "@/lib/ai/messages";
import { roundDateTimeLocalString, stepDateTimeLocalString } from "@/lib/date";
import { WheelStepInput } from "./WheelStepInput";
import {
  DEFAULT_LIGHT_BY_HALL,
  LIGHT_LEVELS_BY_HALL,
  facilityHasLightControl,
  lightHallOf,
  normalizeLightLevelForHall,
  type LightHall,
} from "@/lib/lightLevels";

const DEFAULT_FACILITY_COLOR = "#64748b";

// Beslutning: bookinger oprettet direkte af personalet her (i modsætning til
// dem der kommer via mailindbakken/portalen) er altid bekræftet med det
// samme - der er ikke brug for et separat status-felt i denne formular
// (fjernet efter feedback fra centeret, som ikke bruger de mellemliggende
// statusser fra GIBBS).
const DIRECT_BOOKING_STATUS = "bekraeftet";

function toLocalInput(iso: string) {
  return iso.slice(0, 16);
}

let slotKeySeq = 0;
function newSlotKey() {
  slotKeySeq += 1;
  return `slot_${slotKeySeq}`;
}

interface Slot {
  key: string;
  facilityId: string;
  start: string;
  end: string;
  saving: boolean;
  createdId?: string;
  /** Sat i stedet for `createdId` når slotten er oprettet som en sæsonbooking - antal ugentlige forekomster der blev oprettet. */
  createdCount?: number;
  /** Konflikt for en almindelig enkeltbooking (ét tidsrum). */
  conflicts?: BookingDTO[];
  /** Konflikter for en sæsonbooking - én liste af konflikter pr. dato der rammer en eksisterende booking. */
  seasonConflicts?: { date: string; conflicts: BookingDTO[] }[];
  /**
   * Ikke-blokerende bemærkninger for en almindelig enkeltbooking - fra løst
   * koblede faciliteter (fx klatrevæg/opvisningshal, se conflictMode "warn"
   * i src/lib/facilities.ts). Sættes kun ved succesfuld oprettelse, i
   * modsætning til `conflicts` som forhindrer oprettelsen.
   */
  warnings?: BookingDTO[];
  /** Samme som `warnings`, men for en sæsonbooking - grupperet pr. dato. */
  seasonWarnings?: { date: string; warnings: BookingDTO[] }[];
  /** "Først til mølle": datoer der blev sprunget over fordi hallen var optaget, og et udkast til mail om dem. */
  skippedDates?: string[];
  partialMail?: { to: string; subject: string; body: string; status?: "sending" | "sent" | "simulated" | "failed"; error?: string };
  error?: string;
}

export function BookingFormModal({
  facilities,
  organizations,
  defaultFacilityId,
  defaultStart,
  booking,
  onClose,
  onSaved,
}: {
  facilities: FacilityDTO[];
  organizations: OrganizationDTO[];
  defaultFacilityId?: string;
  defaultStart?: string;
  /** Angiv denne for at redigere en eksisterende booking i stedet for at oprette en ny. */
  booking?: BookingDTO;
  onClose: () => void;
  onSaved: () => void;
}) {
  const isEditing = !!booking;

  // Felter der er fælles for booking(er) - uanset om der oprettes én eller
  // flere faciliteter på samme tid (fx en hal og et mødelokale samtidig, så
  // man ikke skal taste kontaktoplysninger ind to gange).
  const [title, setTitle] = useState(booking?.title ?? "");
  const [organizationId, setOrganizationId] = useState(booking?.organizationId ?? "");
  const [contactName, setContactName] = useState(booking?.contactName ?? "");
  const [contactEmail, setContactEmail] = useState(booking?.contactEmail ?? "");
  const [notes, setNotes] = useState(booking?.notes ?? "");
  // Kontrolgebyr ved misbrug af en onlinebooking (handelsbetingelserne punkt 10) - kun for bookinger købt via portalen.
  const [feeOpen, setFeeOpen] = useState(false);
  const [feeReason, setFeeReason] = useState("");
  const [feeBusy, setFeeBusy] = useState(false);
  const [feeMsg, setFeeMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function sendControlFee() {
    if (!booking) return;
    if (!window.confirm("Registrere et kontrolgebyr på 750 kr. og sende kunden en mail om det? Det kan ikke fortrydes her.")) return;
    setFeeBusy(true);
    setFeeMsg(null);
    try {
      const res = await fetch(`/api/bookings/${booking.id}/kontrolgebyr`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: feeReason }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setFeeMsg({ ok: true, text: "Kontrolgebyret er registreret, og kunden har fået en mail. Husk at sende en betalingsanmodning på 750 kr." });
        setFeeOpen(false);
      } else {
        setFeeMsg({ ok: false, text: data.error ?? "Kunne ikke registrere kontrolgebyret" });
      }
    } catch {
      setFeeMsg({ ok: false, text: "Kunne ikke registrere kontrolgebyret" });
    }
    setFeeBusy(false);
  }
  // "VIGTIG/KAMP": markerer at denne ene forekomst er en kampdag i stedet
  // for almindelig træning - se IMPORTANT_ACCENT_CLASS i statusLabels.ts for
  // hvordan det vises i kalenderen, og schema.ts for baggrunden.
  const [important, setImportant] = useState(booking?.important ?? false);
  // Lysniveau i hallen - sendes til CTS. Niveauerne afhænger af hallen (Opvisningshallen 400/700/1000,
  // Træningshallen 500/700) - se src/lib/lightLevels.ts. null = hallens standard; det gyldige niveau
  // (lightLevel) udledes længere nede, når vi kender hallen.
  const [lightRaw, setLightRaw] = useState<number | null>(booking?.lightLevel ?? null);
  // Ved redigering af en sæsonbooking: gælder et nyt lysniveau kun denne dag, eller hele resten af sæsonen?
  const [lightScope, setLightScope] = useState<"this" | "rest">("this");
  const [error, setError] = useState<string | null>(null);

  function selectOrganization(newId: string) {
    setOrganizationId(newId);
    // Foreslå automatisk foreningens registrerede kontaktperson (typisk
    // formanden) - men feltet forbliver frit redigerbart, fordi det ind
    // imellem er en anden end formanden, der booker og derfor skal have
    // bekræftelses-/aflysningsmailen.
    const org = organizations.find((o) => o.id === newId);
    if (org) {
      setContactName(org.contactName ?? "");
      setContactEmail(org.contactEmail ?? "");
    }
  }

  // ---------------------------------------------------------------------
  // Redigeringstilstand: én eksisterende booking, én facilitet/tidsrum.
  // ---------------------------------------------------------------------
  const [editFacilityId, setEditFacilityId] = useState(booking?.facilityId ?? "");
  const [editStart, setEditStart] = useState(booking ? toLocalInput(booking.startsAt) : "");
  const [editEnd, setEditEnd] = useState(booking ? toLocalInput(booking.endsAt) : "");
  const [editSaving, setEditSaving] = useState(false);
  const [editConflicts, setEditConflicts] = useState<BookingDTO[] | null>(null);
  /**
   * Ikke-blokerende bemærkning fra en løst koblet facilitet (fx
   * klatrevæg/opvisningshal). I modsætning til `editConflicts` forhindrer
   * dette ikke gemningen - sættes først NÅR ændringen allerede er gemt, og
   * bruges til at holde formularen åben (i stedet for straks at lukke via
   * `onSaved()`), så brugeren ser bemærkningen før de selv lukker den.
   */
  const [editWarnings, setEditWarnings] = useState<BookingDTO[] | null>(null);

  // Sæson-flytning ved redigering: når man ændrer facilitet/tidspunkt på en
  // booking der er del af en sæson, spørges der først om kun denne ene
  // forekomst eller hele resten af sæsonen skal flyttes (Martin) - se
  // handleSaveEditClick/submitSeasonMove. Tidligere var det slet ikke muligt
  // at flytte en hel eksisterende sæson på én gang fra redigeringsformularen.
  const [seasonEditChoiceOpen, setSeasonEditChoiceOpen] = useState(false);
  const [seasonMoveSaving, setSeasonMoveSaving] = useState(false);
  const [seasonMoveConflictsByDate, setSeasonMoveConflictsByDate] = useState<Record<string, BookingDTO[]> | null>(
    null
  );

  function editHasTimeOrFacilityChange(): boolean {
    if (!booking) return false;
    const startsAt = editStart.length === 16 ? `${editStart}:00` : editStart;
    const endsAt = editEnd.length === 16 ? `${editEnd}:00` : editEnd;
    return editFacilityId !== booking.facilityId || startsAt !== booking.startsAt || endsAt !== booking.endsAt;
  }

  function lightLevelChanged(): boolean {
    if (!booking) return false;
    const bookingHall: LightHall = lightHallOf(booking.facilityId, facilities) ?? "opvisning";
    return lightLevel !== normalizeLightLevelForHall(booking.lightLevel ?? DEFAULT_LIGHT_BY_HALL[bookingHall], bookingHall);
  }

  /** Er "hele resten af sæsonen" valgt for et ændret lysniveau, sættes niveauet nu på denne og alle senere forekomster. */
  async function applySeasonLightIfNeeded() {
    if (!booking?.seasonGroupId || !lightLevelChanged() || lightScope !== "rest") return;
    await fetch(`/api/bookings/season/${booking.seasonGroupId}/light`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ anchorBookingId: booking.id, lightLevel }),
    });
  }

  /** Klik på "Gem ændringer": spørger først om sæson-omfang, hvis relevant. */
  function handleSaveEditClick() {
    if (booking?.seasonGroupId && editHasTimeOrFacilityChange()) {
      setSeasonEditChoiceOpen(true);
      return;
    }
    submitEdit(false);
  }

  /** Flytter HELE resten af sæsonen via /api/bookings/season/[id]/move - se den route for detaljer. */
  async function submitSeasonMove(force: boolean) {
    if (!booking?.seasonGroupId || !editFacilityId || !editStart || !editEnd) {
      setError("Udfyld facilitet, starttid og sluttid.");
      return;
    }
    setSeasonMoveSaving(true);
    setError(null);
    const startsAt = editStart.length === 16 ? `${editStart}:00` : editStart;
    const endsAt = editEnd.length === 16 ? `${editEnd}:00` : editEnd;
    const res = await fetch(`/api/bookings/season/${booking.seasonGroupId}/move`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ anchorBookingId: booking.id, facilityId: editFacilityId, startsAt, endsAt, force }),
    });
    setSeasonMoveSaving(false);
    if (res.status === 409) {
      const data = await res.json();
      setSeasonMoveConflictsByDate(data.conflictsByDate);
      return;
    }
    if (!res.ok) {
      setError("Der opstod en fejl. Prøv igen.");
      return;
    }
    setSeasonMoveConflictsByDate(null);
    await applySeasonLightIfNeeded();
    onSaved();
  }

  /** Alternativet til "Dobbeltbook" ved en sæson-flytnings-konflikt - aflyser alle konflikterende bookinger på tværs af datoer, og gemmer derefter. */
  async function cancelSeasonMoveConflictsAndSave() {
    if (!seasonMoveConflictsByDate) return;
    setSeasonMoveSaving(true);
    const allConflicts = Object.values(seasonMoveConflictsByDate).flat();
    for (const conflict of allConflicts) {
      // eslint-disable-next-line no-await-in-loop
      await fetch(`/api/bookings/${conflict.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "aflyst", cancelReason: title.trim() || undefined }),
      });
    }
    await submitSeasonMove(true);
  }

  async function submitEdit(force: boolean) {
    if (!editFacilityId || !editStart || !editEnd) {
      setError("Udfyld facilitet, starttid og sluttid.");
      return;
    }
    setEditSaving(true);
    setError(null);
    setEditWarnings(null);
    const fallbackTitle = organizations.find((o) => o.id === organizationId)?.name ?? "Booking";
    const res = await fetch(`/api/bookings/${booking!.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        facilityId: editFacilityId,
        title: title || fallbackTitle,
        organizationId: organizationId || null,
        contactName: contactName || null,
        contactEmail: contactEmail || null,
        // datetime-local giver "YYYY-MM-DDTHH:mm" - vi gemmer altid naive
        // lokale klokkeslæt-strenge (se src/lib/date.ts), aldrig UTC/toISOString.
        startsAt: editStart.length === 16 ? `${editStart}:00` : editStart,
        endsAt: editEnd.length === 16 ? `${editEnd}:00` : editEnd,
        notes: notes || null,
        important,
        ...(lightLevelChanged() && !(booking!.seasonGroupId && lightScope === "rest") ? { lightLevel } : {}),
        force,
        // Status røres slet ikke ved redigering - PATCH-endpointet bevarer
        // den eksisterende status uændret, når feltet udelades.
      }),
    });
    setEditSaving(false);
    if (res.status === 409) {
      const data = await res.json();
      setEditConflicts(data.conflicts);
      return;
    }
    if (!res.ok) {
      setError("Der opstod en fejl. Prøv igen.");
      return;
    }
    await applySeasonLightIfNeeded();
    const data = await res.json();
    if (data.warnings && data.warnings.length > 0) {
      // Ændringen ER gemt allerede - dette er kun en bemærkning, ikke en
      // blokering, så vi holder formularen åben og lader brugeren selv lukke
      // den, i stedet for at kalde `onSaved()` med det samme.
      setEditWarnings(data.warnings);
      return;
    }
    onSaved();
  }

  /**
   * Aflyser de(n) konflikterende booking(er) (samme aflysningsflow som alle
   * andre steder - se PATCH /api/bookings/[id], som automatisk sender en
   * aflysningsmail), og gemmer derefter selve redigeringen. Alternativet til
   * "Dobbeltbook" i konflikt-boksen ved redigering af en booking (Martin).
   */
  async function cancelEditConflictsAndSave() {
    if (!editConflicts || editConflicts.length === 0) return;
    setEditSaving(true);
    for (const conflict of editConflicts) {
      // eslint-disable-next-line no-await-in-loop
      await fetch(`/api/bookings/${conflict.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "aflyst", cancelReason: title.trim() || undefined }),
      });
    }
    await submitEdit(true);
  }

  // ---------------------------------------------------------------------
  // Oprettelsestilstand: én eller flere faciliteter/tidsrum på samme
  // booking (fx en hal OG et mødelokale samtidig), så man ikke skal
  // gentage titel/forening/kontakt for hver facilitet. Hver facilitet
  // bliver sin egen selvstændige booking i databasen, og kan derfor
  // efterfølgende redigeres eller aflyses hver for sig (fx hvis hallen
  // skal bruges i 3 timer, men mødelokalet kun i 2).
  // ---------------------------------------------------------------------
  const [slots, setSlots] = useState<Slot[]>(() => {
    const start = defaultStart ? toLocalInput(defaultStart) : "";
    return [
      {
        key: newSlotKey(),
        facilityId: defaultFacilityId ?? "",
        // Samme "start + 1 time"-forslag som handleSlotStartChange bruger,
        // når brugeren selv skifter starttidspunktet - så en booking der er
        // forudfyldt via dobbeltklik i kalenderen (se CalendarClient) også
        // får et fornuftigt sluttidspunkt foreslået med det samme.
        start,
        end: start ? stepDateTimeLocalString(start, 60) : "",
        saving: false,
      },
    ];
  });

  // Hallen lysvælgeren gælder for (ved redigering: den valgte facilitet, ellers første facilitet med lysstyring).
  const lightHall: LightHall =
    (isEditing
      ? lightHallOf(editFacilityId, facilities)
      : slots.map((s) => lightHallOf(s.facilityId, facilities)).find((h) => h !== null)) ?? "opvisning";
  const lightLevel = normalizeLightLevelForHall(lightRaw ?? DEFAULT_LIGHT_BY_HALL[lightHall], lightHall);
  const setLightLevel = setLightRaw;

  // Sæsonbooking: når afkrydset, oprettes hver facilitet/tidsrum ovenfor ikke
  // som én booking, men som én booking PR. UGE fra facilitetens starttidspunkt
  // og frem til og med `repeatUntil` - samme ugedag og klokkeslæt hver gang
  // (fx "hver tirsdag 16-18"). Gælder kun ved oprettelse af nye bookinger, ikke
  // ved redigering af en allerede oprettet enkelt forekomst - at redigere hele
  // en eksisterende sæson på én gang er ikke understøttet endnu.
  const [repeatWeekly, setRepeatWeekly] = useState(false);
  const [repeatUntil, setRepeatUntil] = useState("");
  // Sat til true så snart brugeren selv har rettet i "Gentages til og med" -
  // fra det tidspunkt overskriver vi ikke længere feltet automatisk, selvom
  // startdatoen ovenfor ændres igen.
  const [repeatUntilTouched, setRepeatUntilTouched] = useState(false);

  // Sat til true når mindst én facilitet blev oprettet med en (ikke-blokerende)
  // bemærkning fra en løst koblet facilitet - da forhindrer vi den ellers
  // automatiske lukning af formularen efter oprettelse, så brugeren når at se
  // bemærkningen, og viser i stedet en eksplicit "Luk"-knap.
  const [createdWithWarnings, setCreatedWithWarnings] = useState(false);

  function updateSlot(key: string, patch: Partial<Slot>) {
    setSlots((prev) => prev.map((s) => (s.key === key ? { ...s, ...patch } : s)));
  }

  function addSlot() {
    setSlots((prev) => {
      // Ny facilitet arver dato/tidspunkt fra den FØRSTE facilitet (samme
      // logik som når man ændrer tidspunktet på den bagefter), ikke bare den
      // seneste - så man typisk kun skal taste tidspunktet én gang.
      const first = prev[0];
      const usedIds = new Set(prev.map((s) => s.facilityId));
      const nextFacility = facilities.find((f) => !f.archived && !usedIds.has(f.id)) ?? facilities[0];
      return [
        ...prev,
        {
          key: newSlotKey(),
          facilityId: nextFacility?.id ?? "",
          start: first?.start ?? "",
          end: first?.end ?? "",
          saving: false,
        },
      ];
    });
  }

  function removeSlot(key: string) {
    setSlots((prev) => prev.filter((s) => s.key !== key));
  }

  /**
   * Håndterer at brugeren ændrer starttidspunktet for én facilitet:
   * - sluttidspunktet for den samme facilitet foreslås automatisk som
   *   start + 1 time (langt de fleste bookinger er netop 1 time - man kan
   *   altid selv justere sluttiden bagefter, fx +/- et kvarter)
   * - er det den FØRSTE facilitet (index 0) der ændres, kopieres valget
   *   videre til de øvrige (endnu ikke oprettede) faciliteter, så man ikke
   *   skal indtaste samme dato/tid flere gange - hver af dem forbliver dog
   *   frit redigerbar bagefter (fx hvis hallen skal bruges længere end
   *   mødelokalet).
   */
  // Standard-slutdato for en sæsonbooking: den 1. maj året efter sæsonens
  // startdato (fx en sæson der starter i august 2026 foreslås afsluttet
  // 1/5-2027) - de fleste sæsoner (skoleår/idrætssæson) slutter omkring der,
  // så det er et fornuftigt udgangspunkt som brugeren altid kan ændre.
  function defaultRepeatUntil(startValue: string): string {
    const startYear = startValue ? Number(startValue.slice(0, 4)) : new Date().getFullYear();
    const year = Number.isFinite(startYear) ? startYear + 1 : new Date().getFullYear() + 1;
    return `${year}-05-01`;
  }

  function handleSlotStartChange(index: number, value: string) {
    const newEnd = value ? stepDateTimeLocalString(value, 60) : "";
    setSlots((prev) =>
      prev.map((s, i) => {
        if (i === index) return { ...s, start: value, end: newEnd };
        if (index === 0 && !s.createdId) return { ...s, start: value, end: newEnd };
        return s;
      })
    );
    // Hold "Gentages til og med" opdateret med standardforslaget, indtil
    // brugeren selv har rettet i feltet - så den følger med, hvis man f.eks.
    // sætter krydset i "Gentag ugentligt" FØR man har valgt startdato.
    if (index === 0 && repeatWeekly && !repeatUntilTouched) {
      setRepeatUntil(defaultRepeatUntil(value));
    }
  }

  async function createSingleSlot(slot: Slot, force: boolean): Promise<{ ok: boolean; hasWarnings: boolean }> {
    updateSlot(slot.key, {
      saving: true,
      error: undefined,
      conflicts: force ? slot.conflicts : undefined,
      warnings: undefined,
    });
    const fallbackTitle = organizations.find((o) => o.id === organizationId)?.name ?? "Booking";
    const res = await fetch("/api/bookings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        facilityId: slot.facilityId,
        title: title || fallbackTitle,
        organizationId: organizationId || null,
        contactName: contactName || null,
        contactEmail: contactEmail || null,
        startsAt: slot.start.length === 16 ? `${slot.start}:00` : slot.start,
        endsAt: slot.end.length === 16 ? `${slot.end}:00` : slot.end,
        notes: notes || null,
        important,
        lightLevel,
        status: DIRECT_BOOKING_STATUS,
        force,
      }),
    });
    if (res.status === 409) {
      const data = await res.json();
      updateSlot(slot.key, { saving: false, conflicts: data.conflicts });
      return { ok: false, hasWarnings: false };
    }
    if (!res.ok) {
      updateSlot(slot.key, { saving: false, error: "Der opstod en fejl. Prøv igen." });
      return { ok: false, hasWarnings: false };
    }
    const data = await res.json();
    const warnings: BookingDTO[] | undefined =
      data.warnings && data.warnings.length > 0 ? data.warnings : undefined;
    updateSlot(slot.key, {
      saving: false,
      createdId: data.booking.id,
      conflicts: undefined,
      error: undefined,
      warnings,
    });
    return { ok: true, hasWarnings: !!warnings };
  }

  /**
   * Opretter slotten som en sæsonbooking: én booking pr. ugentlig forekomst
   * fra slottens starttidspunkt og frem til og med `repeatUntil`, alle
   * grupperet under samme seasonGroupId (se /api/bookings/season). Ugedagen
   * behøver ikke angives særskilt - den udledes af starttidspunktets dato.
   */
  async function createSeasonSlot(slot: Slot, force: boolean, skipConflicts = false): Promise<{ ok: boolean; hasWarnings: boolean }> {
    updateSlot(slot.key, {
      saving: true,
      error: undefined,
      seasonConflicts: force ? slot.seasonConflicts : undefined,
      seasonWarnings: undefined,
    });
    const fallbackTitle = organizations.find((o) => o.id === organizationId)?.name ?? "Booking";
    const res = await fetch("/api/bookings/season", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        facilityId: slot.facilityId,
        title: title || fallbackTitle,
        organizationId: organizationId || null,
        contactName: contactName || null,
        contactEmail: contactEmail || null,
        startDate: slot.start.slice(0, 10),
        startTime: slot.start.slice(11, 16),
        endTime: slot.end.slice(11, 16),
        until: repeatUntil,
        notes: notes || null,
        important,
        lightLevel,
        status: DIRECT_BOOKING_STATUS,
        force,
        skipConflicts,
      }),
    });
    if (res.status === 409) {
      const data = await res.json();
      if (data.error === "alle_optaget") {
        updateSlot(slot.key, { saving: false, error: data.message });
        return { ok: false, hasWarnings: false };
      }
      const seasonConflicts = Object.entries(data.conflictsByDate as Record<string, BookingDTO[]>)
        .map(([date, conflicts]) => ({ date, conflicts }))
        .sort((a, b) => a.date.localeCompare(b.date));
      updateSlot(slot.key, { saving: false, seasonConflicts });
      return { ok: false, hasWarnings: false };
    }
    if (!res.ok) {
      updateSlot(slot.key, { saving: false, error: "Der opstod en fejl. Prøv igen." });
      return { ok: false, hasWarnings: false };
    }
    const data = await res.json();
    const warningsByDate = data.warningsByDate as Record<string, BookingDTO[]> | undefined;
    const seasonWarnings =
      warningsByDate && Object.keys(warningsByDate).length > 0
        ? Object.entries(warningsByDate)
            .map(([date, warnings]) => ({ date, warnings }))
            .sort((a, b) => a.date.localeCompare(b.date))
        : undefined;
    const skippedDates = (data.skippedDates as string[] | undefined) ?? [];
    updateSlot(slot.key, {
      saving: false,
      createdId: data.seasonGroupId,
      createdCount: data.createdBookingIds.length,
      seasonConflicts: undefined,
      error: undefined,
      seasonWarnings,
      skippedDates: skippedDates.length > 0 ? skippedDates : undefined,
      partialMail: data.mailDraft ? { ...data.mailDraft, to: data.mailDraft.to || contactEmail || "" } : undefined,
    });
    // Mailudkastet skal ses af brugeren, så formularen holdes åben (som ved bemærkninger).
    return { ok: true, hasWarnings: !!seasonWarnings || !!data.mailDraft };
  }

  /** Sender det (evt. rettede) mailudkast om de sprungne datoer via systemet. */
  async function sendPartialMail(slot: Slot) {
    const m = slot.partialMail;
    if (!m) return;
    updateSlot(slot.key, { partialMail: { ...m, status: "sending", error: undefined } });
    try {
      const res = await fetch("/api/mail/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to: m.to, subject: m.subject, text: m.body, bookingId: slot.createdId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        updateSlot(slot.key, { partialMail: { ...m, status: "failed", error: data.error ?? "Mailen kunne ikke sendes." } });
        return;
      }
      updateSlot(slot.key, { partialMail: { ...m, status: data.status === "simuleret" ? "simulated" : "sent" } });
    } catch {
      updateSlot(slot.key, { partialMail: { ...m, status: "failed", error: "Mailen kunne ikke sendes." } });
    }
  }

  async function createSlot(slot: Slot, force: boolean, skipConflicts = false): Promise<{ ok: boolean; hasWarnings: boolean }> {
    if (!slot.facilityId || !slot.start || !slot.end) {
      updateSlot(slot.key, { error: "Udfyld facilitet, starttid og sluttid." });
      return { ok: false, hasWarnings: false };
    }
    if (repeatWeekly) {
      if (!repeatUntil) {
        updateSlot(slot.key, { error: "Angiv en slutdato for gentagelsen (\"Gentages til og med\")." });
        return { ok: false, hasWarnings: false };
      }
      if (repeatUntil < slot.start.slice(0, 10)) {
        updateSlot(slot.key, { error: "Slutdatoen for gentagelsen skal ligge efter startdatoen." });
        return { ok: false, hasWarnings: false };
      }
      return createSeasonSlot(slot, force, skipConflicts);
    }
    return createSingleSlot(slot, force);
  }

  /**
   * Aflyser de(n) konflikterende booking(er) (samme aflysningsflow som alle
   * andre steder - se PATCH /api/bookings/[id], som automatisk sender en
   * aflysningsmail), og opretter derefter den nye booking. Alternativet til
   * "Dobbeltbook" i konflikt-boksen (Martin).
   */
  async function cancelConflictsAndCreate(slot: Slot) {
    if (!slot.conflicts || slot.conflicts.length === 0) return;
    updateSlot(slot.key, { saving: true });
    for (const conflict of slot.conflicts) {
      // eslint-disable-next-line no-await-in-loop
      await fetch(`/api/bookings/${conflict.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "aflyst", cancelReason: title.trim() || undefined }),
      });
    }
    const result = await createSlot(slot, true);
    if (result.hasWarnings) setCreatedWithWarnings(true);
  }

  /** Samme som `cancelConflictsAndCreate`, men for en sæsonbookings konflikter på tværs af flere datoer. */
  async function cancelSeasonConflictsAndCreate(slot: Slot) {
    if (!slot.seasonConflicts || slot.seasonConflicts.length === 0) return;
    updateSlot(slot.key, { saving: true });
    const uniqueConflictIds = Array.from(
      new Set(slot.seasonConflicts.flatMap(({ conflicts }) => conflicts.map((c) => c.id)))
    );
    for (const conflictId of uniqueConflictIds) {
      // eslint-disable-next-line no-await-in-loop
      await fetch(`/api/bookings/${conflictId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "aflyst", cancelReason: title.trim() || undefined }),
      });
    }
    const result = await createSlot(slot, true);
    if (result.hasWarnings) setCreatedWithWarnings(true);
  }

  async function submitCreate() {
    setError(null);
    const pending = slots.filter((s) => !s.createdId);
    if (pending.length === 0) {
      onSaved();
      return;
    }
    // Bemærk: `ok` afgøres af createSlot's returværdi, IKKE ved bagefter at
    // læse `slots`-state igen - at kalde `onSaved()` (som lukker formularen
    // via en state-opdatering i CalendarClient) inde i et setSlots-callback
    // udløser Reacts "Cannot update a component while rendering a different
    // component"-advarsel, fordi det opdaterer en anden komponent midt i
    // beregningen af denne komponents eget state. Ved i stedet at samle
    // succes-status løbende under selve løkken, kan vi kalde `onSaved()` bagefter
    // som et almindeligt (ikke-render) sideeffekt af begivenheds-handleren.
    let allOk = true;
    let anyWarnings = false;
    for (const slot of pending) {
      // eslint-disable-next-line no-await-in-loop
      const result = await createSlot(slot, false);
      if (!result.ok) allOk = false;
      if (result.hasWarnings) anyWarnings = true;
    }
    if (!allOk) return;
    if (anyWarnings) {
      // Bookingen/bookingerne ER oprettet allerede - dette er kun en
      // bemærkning, ikke en blokering - så vi holder formularen åben og
      // lader brugeren se bemærkningen, i stedet for straks at kalde
      // `onSaved()`.
      setCreatedWithWarnings(true);
    } else {
      onSaved();
    }
  }

  const anySlotSaving = slots.some((s) => s.saving);
  const allSlotsCreated = slots.length > 0 && slots.every((s) => s.createdId);

  return (
    <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-slate-900/40 p-0 md:p-4 print:hidden">
      <div className="w-full md:max-w-lg bg-white rounded-t-2xl md:rounded-2xl shadow-xl max-h-[90vh] overflow-y-auto">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between sticky top-0 bg-white">
          <h3 className="font-semibold text-slate-900">{isEditing ? "Rediger booking" : "Ny booking"}</h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700 text-xl leading-none">
            &times;
          </button>
        </div>

        <div className="p-5 space-y-4">
          {error && <div className="text-sm text-red-600">{error}</div>}

          {isEditing ? (
            <>
              {seasonEditChoiceOpen && (
                <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 space-y-2">
                  <div className="font-medium text-blue-900 text-sm">
                    Dette er en sæsonbooking. Skal flytningen kun gælde denne ene forekomst, eller hele resten af
                    sæsonen?
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <button
                      onClick={() => {
                        setSeasonEditChoiceOpen(false);
                        submitSeasonMove(false);
                      }}
                      disabled={seasonMoveSaving}
                      className="w-full rounded-lg bg-blue-600 text-white text-sm font-medium py-2 hover:bg-blue-700 disabled:opacity-50"
                    >
                      {seasonMoveSaving ? "Gemmer..." : "Flyt hele sæsonen (resten af den)"}
                    </button>
                    <button
                      onClick={() => {
                        setSeasonEditChoiceOpen(false);
                        submitEdit(false);
                      }}
                      disabled={editSaving}
                      className="w-full rounded-lg border border-slate-300 text-slate-700 text-sm font-medium py-2 hover:bg-slate-50 disabled:opacity-50"
                    >
                      Flyt kun denne booking
                    </button>
                    <button
                      onClick={() => setSeasonEditChoiceOpen(false)}
                      className="w-full text-center text-xs text-slate-400 hover:text-slate-600 py-1"
                    >
                      Annullér
                    </button>
                  </div>
                </div>
              )}

              {seasonMoveConflictsByDate && Object.keys(seasonMoveConflictsByDate).length > 0 && (
                <div className="rounded-xl border border-red-200 bg-red-50 p-4 space-y-2 max-h-60 overflow-y-auto">
                  <div className="font-medium text-red-800 text-sm">
                    {Object.keys(seasonMoveConflictsByDate).length} af forekomsterne konflikter med eksisterende
                    booking(er):
                  </div>
                  {Object.keys(seasonMoveConflictsByDate)
                    .sort()
                    .map((date) => (
                      <div key={date} className="space-y-1">
                        <div className="text-xs font-medium text-red-700">{formatDaDate(`${date}T00:00:00`)}</div>
                        {seasonMoveConflictsByDate[date].map((c) => (
                          <div key={c.id} className="text-sm text-red-700 pl-2">
                            {c.title} - {formatDaTime(c.startsAt)}-{formatDaTime(c.endsAt)}
                          </div>
                        ))}
                      </div>
                    ))}
                  <div className="flex gap-1.5 mt-1">
                    <button
                      onClick={() => submitSeasonMove(true)}
                      disabled={seasonMoveSaving}
                      className="flex-1 rounded-lg bg-red-600 text-white text-xs font-medium py-1.5 hover:bg-red-700 disabled:opacity-50"
                    >
                      {seasonMoveSaving ? "Gemmer..." : "Dobbeltbook"}
                    </button>
                    <button
                      onClick={cancelSeasonMoveConflictsAndSave}
                      disabled={seasonMoveSaving}
                      className="flex-1 rounded-lg bg-slate-700 text-white text-xs font-medium py-1.5 hover:bg-slate-800 disabled:opacity-50"
                    >
                      {seasonMoveSaving ? "Gemmer..." : "Aflys de oprindelige bookinger"}
                    </button>
                  </div>
                </div>
              )}

              {editConflicts && editConflicts.length > 0 && (
                <div className="rounded-xl border border-red-200 bg-red-50 p-4 space-y-2">
                  <div className="font-medium text-red-800 text-sm">Der er en konflikt med eksisterende booking(er):</div>
                  {editConflicts.map((c) => (
                    <div key={c.id} className="text-sm text-red-700">
                      {c.title} - {formatDaDate(c.startsAt)} {formatDaTime(c.startsAt)}-{formatDaTime(c.endsAt)}
                    </div>
                  ))}
                  <div className="flex gap-1.5 mt-1">
                    <button
                      onClick={() => submitEdit(true)}
                      disabled={editSaving}
                      className="flex-1 rounded-lg bg-red-600 text-white text-xs font-medium py-1.5 hover:bg-red-700 disabled:opacity-50"
                    >
                      {editSaving ? "Gemmer..." : "Dobbeltbook"}
                    </button>
                    <button
                      onClick={cancelEditConflictsAndSave}
                      disabled={editSaving}
                      className="flex-1 rounded-lg bg-slate-700 text-white text-xs font-medium py-1.5 hover:bg-slate-800 disabled:opacity-50"
                    >
                      {editSaving ? "Gemmer..." : "Aflys den oprindelige booking"}
                    </button>
                  </div>
                </div>
              )}

              {editWarnings && editWarnings.length > 0 && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-2">
                  <div className="font-medium text-amber-800 text-sm">
                    Bemærk - tidspunktet overlapper med booking af en løst koblet facilitet:
                  </div>
                  {editWarnings.map((w) => (
                    <div key={w.id} className="text-sm text-amber-700">
                      {w.title} - {formatDaDate(w.startsAt)} {formatDaTime(w.startsAt)}-{formatDaTime(w.endsAt)}
                    </div>
                  ))}
                  <div className="text-xs text-amber-700">
                    Ændringen er gemt - dette er kun en bemærkning, ikke en blokering.
                  </div>
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Facilitet</label>
                <div className="flex items-center gap-2">
                  <span
                    className="inline-block w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: facilities.find((f) => f.id === editFacilityId)?.color ?? DEFAULT_FACILITY_COLOR }}
                    aria-hidden
                  />
                  <select
                    value={editFacilityId}
                    onChange={(e) => setEditFacilityId(e.target.value)}
                    className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    {facilities
                      .filter((f) => !f.archived)
                      .map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.parentId ? "  – " : ""}
                          {f.name}
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Start</label>
                  <WheelStepInput
                    type="datetime-local"
                    value={editStart}
                    onChange={setEditStart}
                    onRoundedBlur={roundDateTimeLocalString}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Slut</label>
                  <WheelStepInput
                    type="datetime-local"
                    value={editEnd}
                    onChange={setEditEnd}
                    onRoundedBlur={roundDateTimeLocalString}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
            </>
          ) : (
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-sm font-medium text-slate-700">Faciliteter og tidspunkt(er)</label>
              </div>
              <div className="text-xs text-slate-500 mb-2">
                Skal I bruge flere lokaler samtidig (fx en hal og et mødelokale)? Tilføj dem her, så du kun skal
                udfylde kontaktoplysninger én gang - hver facilitet bliver sin egen booking bagefter, og kan
                redigeres for sig (fx med forskellig sluttid).
              </div>
              <div className="space-y-3">
                {slots.map((slot, index) => {
                  const facilityColor = facilities.find((f) => f.id === slot.facilityId)?.color ?? DEFAULT_FACILITY_COLOR;
                  return (
                  <div
                    key={slot.key}
                    className={`rounded-xl border p-3 space-y-2 ${
                      slot.createdId ? "border-green-200 bg-green-50" : "bg-slate-50/50"
                    }`}
                    style={slot.createdId ? undefined : { borderColor: facilityColor, borderLeftWidth: 4 }}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="inline-block w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: facilityColor }}
                        aria-hidden
                      />
                      <select
                        value={slot.facilityId}
                        disabled={!!slot.createdId}
                        onChange={(e) => updateSlot(slot.key, { facilityId: e.target.value })}
                        className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white disabled:opacity-60"
                      >
                        {!slot.facilityId && (
                          <option value="" disabled>
                            Vælg facilitet…
                          </option>
                        )}
                        {facilities
                          .filter((f) => !f.archived)
                          .map((f) => (
                            <option key={f.id} value={f.id}>
                              {f.parentId ? "  – " : ""}
                              {f.name}
                            </option>
                          ))}
                      </select>
                      {slots.length > 1 && !slot.createdId && (
                        <button
                          onClick={() => removeSlot(slot.key)}
                          aria-label="Fjern facilitet"
                          className="text-slate-400 hover:text-red-600 text-lg leading-none px-1"
                        >
                          &times;
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <WheelStepInput
                        type="datetime-local"
                        value={slot.start}
                        disabled={!!slot.createdId}
                        onChange={(v) => handleSlotStartChange(index, v)}
                        onRoundedBlur={roundDateTimeLocalString}
                        className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white disabled:opacity-60"
                      />
                      <WheelStepInput
                        type="datetime-local"
                        value={slot.end}
                        disabled={!!slot.createdId}
                        onChange={(v) => updateSlot(slot.key, { end: v })}
                        onRoundedBlur={roundDateTimeLocalString}
                        className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white disabled:opacity-60"
                      />
                    </div>
                    {slot.createdId && (
                      <div className="text-xs font-medium text-green-700">
                        {slot.createdCount ? `Oprettet (${slot.createdCount} forekomster)` : "Oprettet"}
                      </div>
                    )}
                    {slot.error && <div className="text-xs text-red-600">{slot.error}</div>}
                    {slot.conflicts && slot.conflicts.length > 0 && (
                      <div className="rounded-lg border border-red-200 bg-red-50 p-2.5 space-y-1.5">
                        <div className="font-medium text-red-800 text-xs">Der er en konflikt med eksisterende booking(er):</div>
                        {slot.conflicts.map((c) => (
                          <div key={c.id} className="text-xs text-red-700">
                            {c.title} - {formatDaDate(c.startsAt)} {formatDaTime(c.startsAt)}-{formatDaTime(c.endsAt)}
                          </div>
                        ))}
                        <div className="flex gap-1.5 mt-1">
                          <button
                            onClick={async () => {
                              const result = await createSlot(slot, true);
                              if (result.hasWarnings) setCreatedWithWarnings(true);
                            }}
                            disabled={slot.saving}
                            className="flex-1 rounded-lg bg-red-600 text-white text-xs font-medium py-1.5 hover:bg-red-700 disabled:opacity-50"
                          >
                            {slot.saving ? "Gemmer..." : "Dobbeltbook"}
                          </button>
                          <button
                            onClick={() => cancelConflictsAndCreate(slot)}
                            disabled={slot.saving}
                            className="flex-1 rounded-lg bg-slate-700 text-white text-xs font-medium py-1.5 hover:bg-slate-800 disabled:opacity-50"
                          >
                            {slot.saving ? "Gemmer..." : "Aflys den oprindelige booking"}
                          </button>
                        </div>
                      </div>
                    )}
                    {slot.warnings && slot.warnings.length > 0 && (
                      <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 space-y-1.5">
                        <div className="font-medium text-amber-800 text-xs">
                          Bemærk - overlapper med booking af en løst koblet facilitet:
                        </div>
                        {slot.warnings.map((w) => (
                          <div key={w.id} className="text-xs text-amber-700">
                            {w.title} - {formatDaDate(w.startsAt)} {formatDaTime(w.startsAt)}-{formatDaTime(w.endsAt)}
                          </div>
                        ))}
                      </div>
                    )}
                    {slot.seasonConflicts && slot.seasonConflicts.length > 0 && (
                      <div className="rounded-lg border border-red-200 bg-red-50 p-2.5 space-y-1.5">
                        <div className="font-medium text-red-800 text-xs">
                          {slot.seasonConflicts.length} af forekomsterne konflikter med eksisterende booking(er):
                        </div>
                        <div className="max-h-32 overflow-y-auto space-y-1.5">
                          {slot.seasonConflicts.map(({ date, conflicts }) => (
                            <div key={date}>
                              <div className="text-xs font-medium text-red-800">{formatDaDate(`${date}T00:00:00`)}</div>
                              {conflicts.map((c) => (
                                <div key={c.id} className="text-xs text-red-700 pl-2">
                                  {c.title} - {formatDaTime(c.startsAt)}-{formatDaTime(c.endsAt)}
                                </div>
                              ))}
                            </div>
                          ))}
                        </div>
                        <div className="flex gap-1.5 mt-1">
                          <button
                            onClick={async () => {
                              const result = await createSlot(slot, true);
                              if (result.hasWarnings) setCreatedWithWarnings(true);
                            }}
                            disabled={slot.saving}
                            className="flex-1 rounded-lg bg-red-600 text-white text-xs font-medium py-1.5 hover:bg-red-700 disabled:opacity-50"
                          >
                            {slot.saving ? "Gemmer..." : "Dobbeltbook"}
                          </button>
                          <button
                            onClick={() => cancelSeasonConflictsAndCreate(slot)}
                            disabled={slot.saving}
                            className="flex-1 rounded-lg bg-slate-700 text-white text-xs font-medium py-1.5 hover:bg-slate-800 disabled:opacity-50"
                          >
                            {slot.saving ? "Gemmer..." : "Aflys de oprindelige bookinger"}
                          </button>
                        </div>
                        <button
                          onClick={async () => {
                            const result = await createSlot(slot, false, true);
                            if (result.hasWarnings) setCreatedWithWarnings(true);
                            else if (result.ok) onSaved();
                          }}
                          disabled={slot.saving}
                          className="w-full rounded-lg bg-green-700 text-white text-xs font-medium py-1.5 hover:bg-green-800 disabled:opacity-50"
                          title="Beholder de eksisterende bookinger, opretter sæsonen på de ledige datoer og laver et mailudkast om de datoer, der blev sprunget over"
                        >
                          {slot.saving ? "Gemmer..." : "Behold de eksisterende - book kun de ledige datoer + lav mail"}
                        </button>
                      </div>
                    )}
                    {slot.skippedDates && slot.skippedDates.length > 0 && slot.partialMail && (
                      <div className="rounded-lg border border-green-200 bg-green-50 p-2.5 space-y-2">
                        <div className="font-medium text-green-900 text-xs">
                          Sæsonen er oprettet på de ledige datoer. {slot.skippedDates.length} optagede datoer blev sprunget over.
                          Her er et udkast til mail til den, der ønskede tiden - ret den gerne, før den sendes:
                        </div>
                        <input
                          type="email"
                          value={slot.partialMail.to}
                          onChange={(e) => updateSlot(slot.key, { partialMail: { ...slot.partialMail!, to: e.target.value } })}
                          placeholder="Modtagerens mailadresse"
                          className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs bg-white"
                        />
                        <input
                          type="text"
                          value={slot.partialMail.subject}
                          onChange={(e) => updateSlot(slot.key, { partialMail: { ...slot.partialMail!, subject: e.target.value } })}
                          className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs bg-white"
                        />
                        <textarea
                          value={slot.partialMail.body}
                          onChange={(e) => updateSlot(slot.key, { partialMail: { ...slot.partialMail!, body: e.target.value } })}
                          rows={12}
                          className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs bg-white font-mono"
                        />
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            onClick={() => sendPartialMail(slot)}
                            disabled={!slot.partialMail.to.trim() || slot.partialMail.status === "sending" || slot.partialMail.status === "sent"}
                            className="rounded-lg bg-green-700 text-white text-xs font-medium px-3 py-1.5 hover:bg-green-800 disabled:opacity-50"
                          >
                            {slot.partialMail.status === "sending" ? "Sender..." : slot.partialMail.status === "sent" ? "Mail sendt" : "Send mail nu"}
                          </button>
                          <a
                            href={`mailto:${encodeURIComponent(slot.partialMail.to)}?subject=${encodeURIComponent(slot.partialMail.subject)}&body=${encodeURIComponent(slot.partialMail.body)}`}
                            className="rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-medium px-3 py-1.5 hover:bg-slate-50"
                          >
                            Åbn i mailprogram
                          </a>
                          <button
                            onClick={() => {
                              try {
                                navigator.clipboard.writeText(slot.partialMail!.body);
                              } catch {
                                // ignorer - teksten kan stadig markeres og kopieres manuelt
                              }
                            }}
                            className="rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-medium px-3 py-1.5 hover:bg-slate-50"
                          >
                            Kopiér tekst
                          </button>
                        </div>
                        {slot.partialMail.status === "simulated" && (
                          <div className="text-xs text-amber-700">
                            Mailafsendelse er ikke sat op endnu - mailen er kun gemt i notifikationsloggen. Brug &quot;Åbn i mailprogram&quot;.
                          </div>
                        )}
                        {slot.partialMail.status === "failed" && <div className="text-xs text-red-600">{slot.partialMail.error}</div>}
                      </div>
                    )}
                    {slot.seasonWarnings && slot.seasonWarnings.length > 0 && (
                      <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 space-y-1.5">
                        <div className="font-medium text-amber-800 text-xs">
                          {slot.seasonWarnings.length} af forekomsterne overlapper med booking af en løst koblet facilitet:
                        </div>
                        <div className="max-h-32 overflow-y-auto space-y-1.5">
                          {slot.seasonWarnings.map(({ date, warnings }) => (
                            <div key={date}>
                              <div className="text-xs font-medium text-amber-800">{formatDaDate(`${date}T00:00:00`)}</div>
                              {warnings.map((w) => (
                                <div key={w.id} className="text-xs text-amber-700 pl-2">
                                  {w.title} - {formatDaTime(w.startsAt)}-{formatDaTime(w.endsAt)}
                                </div>
                              ))}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                  );
                })}
              </div>
              <button
                onClick={addSlot}
                className="mt-2 text-sm text-blue-600 font-medium hover:text-blue-700"
              >
                + Tilføj facilitet
              </button>
              {slots.length > 1 && (
                <div className="mt-3 text-xs text-slate-500">
                  Titel og kontaktoplysninger nedenfor gælder for alle faciliteterne ovenfor.
                </div>
              )}

              <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50/50 p-3">
                <label className="flex items-center gap-2 text-sm font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={repeatWeekly}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setRepeatWeekly(checked);
                      if (checked && !repeatUntilTouched && !repeatUntil) {
                        setRepeatUntil(defaultRepeatUntil(slots[0]?.start ?? ""));
                      }
                    }}
                    className="rounded border-slate-300"
                  />
                  Gentag ugentligt (sæsonbooking)
                </label>
                <div className="text-xs text-slate-500 mt-1">
                  Opretter en booking hver uge på samme ugedag og tidspunkt som angivet ovenfor - fx &quot;hver
                  tirsdag 16-18&quot; - fra startdatoen og frem til den valgte slutdato.
                </div>
                {repeatWeekly && (
                  <div className="mt-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1">Gentages til og med</label>
                    <input
                      type="date"
                      value={repeatUntil}
                      onChange={(e) => {
                        setRepeatUntil(e.target.value);
                        setRepeatUntilTouched(true);
                      }}
                      className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                    />
                  </div>
                )}
              </div>
            </div>
          )}

          {(isEditing ? facilityHasLightControl(editFacilityId, facilities) : slots.some((s) => facilityHasLightControl(s.facilityId, facilities))) && (
            <div className={`rounded-xl border p-3 ${lightLevel !== DEFAULT_LIGHT_BY_HALL[lightHall] ? "border-amber-300 bg-amber-50" : "border-slate-200 bg-slate-50/50"}`}>
              <div className="text-sm font-medium text-slate-700 mb-2">💡 Lys i hallen</div>
              <div className="flex gap-2">
                {LIGHT_LEVELS_BY_HALL[lightHall].map((lux) => (
                  <button
                    key={lux}
                    type="button"
                    onClick={() => setLightLevel(lux)}
                    className={`flex-1 rounded-lg border px-3 py-2 text-sm font-medium ${
                      lightLevel === lux
                        ? "border-amber-500 bg-amber-400 text-amber-950"
                        : "border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    {lux} lux{lux === DEFAULT_LIGHT_BY_HALL[lightHall] ? " (standard)" : ""}
                  </button>
                ))}
              </div>
              {isEditing && booking?.seasonGroupId && lightLevelChanged() && (
                <div className="mt-2 space-y-1 text-sm text-slate-700">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="radio" checked={lightScope === "this"} onChange={() => setLightScope("this")} />
                    Kun denne dag
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="radio" checked={lightScope === "rest"} onChange={() => setLightScope("rest")} />
                    Hele resten af sæsonen (fra denne dag)
                  </label>
                </div>
              )}
              {!isEditing && repeatWeekly && (
                <div className="text-xs text-slate-500 mt-2">Gælder alle forekomster i sæsonen.</div>
              )}
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Titel</label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Fx GIF Gymnastik - træning"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Forening (valgfri)</label>
            <select
              value={organizationId}
              onChange={(e) => selectOrganization(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="">Ingen</option>
              {organizations
                .filter((o) => !o.archived || o.id === organizationId)
                .map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                    {o.archived ? " (arkiveret)" : ""}
                  </option>
                ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Kontaktnavn</label>
              <input
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Kontakt e-mail</label>
              <input
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div
            className={`rounded-xl border p-3 ${
              important ? "border-orange-300 bg-orange-50" : "border-slate-200 bg-slate-50/50"
            }`}
          >
            <label className="flex items-center gap-2 text-sm font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={important}
                onChange={(e) => setImportant(e.target.checked)}
                className="rounded border-slate-300 text-orange-600 focus:ring-orange-500"
              />
              ⚑ VIGTIG/KAMP
            </label>
            <div className="text-xs text-slate-500 mt-1">
              Sæt kryds hvis denne tid er (eller er blevet til) en kamp - fx en sæsontræningstid, der denne uge
              bruges til en kamp i stedet. Markeres tydeligt i kalenderen, så det ikke overses, at en aflysning her
              kan udløse en bøde til klubben.
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Noter</label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>

        {isEditing && booking?.source === "portal" && booking.contactEmail && (
          <div className="px-5 py-3 border-t border-slate-100 text-sm">
            {feeMsg && <div className={`mb-2 ${feeMsg.ok ? "text-green-700" : "text-red-600"}`}>{feeMsg.text}</div>}
            {!feeOpen ? (
              <button type="button" onClick={() => setFeeOpen(true)} className="text-red-700 underline">
                Misbrug? Opkræv kontrolgebyr (750 kr.)
              </button>
            ) : (
              <div className="space-y-2">
                <label className="block text-slate-700">
                  Hvad skete der? (vises i mailen til kunden)
                  <textarea
                    value={feeReason}
                    onChange={(e) => setFeeReason(e.target.value)}
                    rows={2}
                    placeholder="fx Booket 1 bane, men brugte hele hallen til fodbold"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                  />
                </label>
                <div className="flex gap-2">
                  <button type="button" onClick={() => setFeeOpen(false)} className="rounded-lg border border-slate-300 px-3 py-2 text-slate-700">
                    Fortryd
                  </button>
                  <button
                    type="button"
                    onClick={sendControlFee}
                    disabled={feeBusy || feeReason.trim().length < 5}
                    className="rounded-lg bg-red-600 px-3 py-2 font-medium text-white disabled:opacity-40"
                  >
                    {feeBusy ? "Sender..." : "Registrér og send mail"}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        <div className="px-5 py-4 border-t border-slate-100 flex gap-3 sticky bottom-0 bg-white">
          {isEditing && editWarnings && editWarnings.length > 0 ? (
            // Ændringen er allerede gemt - kun bemærkningen mangler at blive
            // set af brugeren, så der er intet at annullere eller gemme mere.
            <button
              onClick={onSaved}
              className="flex-1 rounded-lg bg-blue-600 py-2.5 text-sm font-medium text-white hover:bg-blue-700"
            >
              Luk
            </button>
          ) : !isEditing && allSlotsCreated && createdWithWarnings ? (
            // Samme situation ved oprettelse: bookingen/bookingerne er
            // allerede oprettet, og vi venter blot på at brugeren har set
            // bemærkningen/bemærkningerne ovenfor.
            <button
              onClick={onSaved}
              className="flex-1 rounded-lg bg-blue-600 py-2.5 text-sm font-medium text-white hover:bg-blue-700"
            >
              Luk
            </button>
          ) : (
            <>
              <button onClick={onClose} className="flex-1 rounded-lg border border-slate-300 py-2.5 text-sm font-medium text-slate-700">
                Annullér
              </button>
              {isEditing ? (
                <button
                  onClick={handleSaveEditClick}
                  disabled={editSaving || seasonMoveSaving}
                  className="flex-1 rounded-lg bg-blue-600 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  {editSaving || seasonMoveSaving ? "Gemmer..." : "Gem ændringer"}
                </button>
              ) : (
                <button
                  onClick={submitCreate}
                  disabled={anySlotSaving || allSlotsCreated}
                  className="flex-1 rounded-lg bg-blue-600 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  {anySlotSaving
                    ? "Gemmer..."
                    : allSlotsCreated
                    ? "Oprettet"
                    : repeatWeekly
                    ? slots.length > 1
                      ? "Opret sæsonbookinger"
                      : "Opret sæsonbooking"
                    : slots.length > 1
                    ? "Opret bookinger"
                    : "Opret booking"}
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
