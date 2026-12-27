import { sqliteTable, text, integer, real, index } from "drizzle-orm/sqlite-core";
import { relations, sql } from "drizzle-orm";

// ---------------------------------------------------------------------------
// Faciliteter (med hierarki: en hal kan opdeles i underressourcer)
// ---------------------------------------------------------------------------
export const facilities = sqliteTable("facilities", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description"),
  parentId: text("parent_id"), // selvreference -> underressource af en anden facilitet
  // Hvordan denne facilitet konflikter med sin `parentId` (irrelevant for
  // topniveau-faciliteter uden forælder). "block" (standard) er den hidtidige
  // opførsel: booking af den ene forhindrer booking af den anden (fx
  // badmintonbaner i træningshallen - banerne kan ikke bruges hvis hele
  // hallen er booket, og omvendt). "warn" er en løsere kobling: de kan godt
  // bookes samtidig (fx en klatrevæg i opvisningshallen - man kan sagtens
  // bruge hallen mens nogen klatrer), men et forsøg på at booke den ene mens
  // den anden allerede er booket i samme tidsrum giver en (ikke-blokerende)
  // bemærkning, så personalet kan tage stilling til det.
  conflictMode: text("conflict_mode", { enum: ["block", "warn"] })
    .notNull()
    .default("block"),
  capacity: integer("capacity"),
  openingHours: text("opening_hours", { mode: "json" }).$type<
    Record<string, { open: string; close: string } | null>
  >(), // pr. ugedag
  pricePerHour: real("price_per_hour").default(0),
  requiresPayment: integer("requires_payment", { mode: "boolean" }).default(false),
  bookingTypes: text("booking_types", { mode: "json" }).$type<string[]>().default(
    sql`'[]'`
  ),
  restrictions: text("restrictions"),
  color: text("color").default("#2563eb"),
  sortOrder: integer("sort_order").default(0),
  archived: integer("archived", { mode: "boolean" }).default(false),
  // Skjuler faciliteten i foreningsportalen (fx badmintonbanerne, som kun må
  // bookes af privatpersoner) - påvirker IKKE den almindelige administration,
  // pedelvisningen eller den offentlige portal for privatpersoner.
  hiddenFromOrgPortal: integer("hidden_from_org_portal", { mode: "boolean" }).default(false),
  // Skjuler faciliteten i DEN OFFENTLIGE PRIVATPERSONPORTAL (det omvendte af
  // hiddenFromOrgPortal ovenfor) - fx Opvisningshallen, Træningshallen,
  // Multisalen, mødelokalerne og Klubsekretariatet, som fra september 2026
  // kun må bookes af foreninger, ikke af privatpersoner (Martin: "alle de
  // øvrige baner skal ikke kunne bookes af privatpersoner - de skal kun være
  // til rådighed for foreningerne"). Påvirker IKKE administrationen,
  // pedelvisningen eller foreningsportalen. Pickleball-/badmintonbanerne
  // (bookableGroupLabel) er IKKE skjult her, da de netop er de eneste
  // faciliteter privatpersoner fortsat må booke.
  hiddenFromPrivatePortal: integer("hidden_from_private_portal", { mode: "boolean" }).default(false),
  // Skjuler faciliteten HELT på infoskærmene (fx badmintonbanerne - de må
  // ikke fremgå af nogen infoskærm, uanset hvilke faciliteter den enkelte
  // skærm ellers er sat op til at vise) - se /api/screens/[id].
  hiddenFromInfoScreen: integer("hidden_from_info_screen", { mode: "boolean" }).default(false),
  // Id'et WeAccess bruger for den fysiske kodedør, hvis denne facilitet har
  // en (fx "traeningshallen"). NULL betyder at faciliteten slet ikke har en
  // kodedør (fx Opvisningshallen, mødelokalerne, klubsekretariatet) - der er
  // derfor intet at generere en adgangskode til. En underressource uden sit
  // eget felt (fx en badmintonbane) arver sin forælders dør - se
  // resolveDoorFacilityId() i src/lib/accessCodes.ts. Der findes p.t. ingen
  // offentlig WeAccess-API til at sende koden videre automatisk (undersøgt
  // september 2026 - kontakt sales@weaccess.dk hvis det skal afklares); indtil
  // videre er feltet kun en intern markering af HVILKE lokaler der overhovedet
  // har en kodedør.
  weAccessDoorId: text("we_access_door_id"),
  // Sætter denne facilitet i en gruppe af INDBYRDES OMBYTTELIGE ressourcer
  // (fx de 6 pickleball-/badmintonbaner, som en gæst er ligeglad med det
  // konkrete banenummer på) - alle faciliteter med samme (ikke-tomme) tekst
  // her tilbydes samlet ÉT sted i den offentlige privatpersonportal, hvor
  // gæsten blot vælger et antal, og systemet selv finder ledige baner i
  // stedet for at gæsten skal klikke sig igennem dem én for én. NULL
  // (standard) betyder faciliteten vises for sig selv som hidtil.
  bookableGroupLabel: text("bookable_group_label"),
  createdAt: text("created_at").default(sql`CURRENT_TIMESTAMP`),
});

export const facilitiesRelations = relations(facilities, ({ many }) => ({
  bookings: many(bookings),
}));

// ---------------------------------------------------------------------------
// Foreninger / organisationer
// ---------------------------------------------------------------------------
export const organizations = sqliteTable("organizations", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  cvr: text("cvr"),
  address: text("address"),
  contactName: text("contact_name"),
  contactEmail: text("contact_email"),
  contactPhone: text("contact_phone"),
  notes: text("notes"),
  billingInfo: text("billing_info"),
  // Foreninger oprettet via foreningsportalen ("Opret forening") starter som
  // "afventer_godkendelse" og kan ikke bruges til at booke, før personalet
  // har godkendt dem i administrationen (se /foreninger). Foreninger oprettet
  // direkte af personalet er godkendt med det samme (standardværdien).
  status: text("status", { enum: ["godkendt", "afventer_godkendelse", "afvist"] })
    .notNull()
    .default("godkendt"),
  // Intern markering - IKKE en rigtig forening (fx den faste "GIC"-bruger
  // personalet selv bruger til kommerciel udlejning af hallen, se seed.ts).
  // Skjules ALTID i den offentlige foreningsportals liste (se
  // /api/portal/organizations), og sorteres øverst i personalets eget
  // forenings-dropdown ved booking (se /api/organizations og
  // (admin)/kalender/page.tsx) - seed-drevet, ingen admin-UI, samme mønster
  // som hiddenFromOrgPortal på facilities.
  internal: integer("internal", { mode: "boolean" }).default(false),
  // Arkiverede foreninger (fejloprettede, nedlagte, fusionerede osv.) skjules
  // fra bookingdropdowns og den offentlige foreningsportal, men bevares - så
  // eksisterende bookinghistorik/aflysningsmails stadig kan finde foreningens
  // navn og (aktuelle) kontaktmail. Se /foreninger. Foreninger uden nogen
  // bookinger kan i stedet slettes helt (se DELETE /api/organizations/[id]).
  archived: integer("archived", { mode: "boolean" }).default(false),
  // "Kan vælges på aflysningslister": styrer om foreningen står i rullemenuen på
  // den offentlige aflysningsliste (/aflysninger). Slås fra for fx pedel/interne.
  showOnCancelList: integer("show_on_cancel_list", { mode: "boolean" }).default(true),
  // "Kan logge ind": styrer om foreningen må logge ind i foreningsportalen (/book/forening).
  // Slås fra for fx pedel/interne personer. Startværdi = showOnCancelList (se seed.ts).
  portalLogin: integer("portal_login", { mode: "boolean" }).default(true),
  createdAt: text("created_at").default(sql`CURRENT_TIMESTAMP`),
});

// ---------------------------------------------------------------------------
// Brugere / roller
// ---------------------------------------------------------------------------
export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  role: text("role", {
    enum: ["admin", "medarbejder", "pedel", "forening", "kunde"],
  }).notNull(),
  organizationId: text("organization_id"),
  phone: text("phone"),
  // Deaktiverede konti kan ikke logge ind (se /api/auth/login), men bevares
  // i stedet for at slette dem, så historik (fx hvem der oprettede en
  // booking) ikke mister sin reference. Sat til false i stedet for at
  // slette rækken ved "Deaktiver bruger" i /brugere.
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  createdAt: text("created_at").default(sql`CURRENT_TIMESTAMP`),
});

// ---------------------------------------------------------------------------
// Bookinger
// ---------------------------------------------------------------------------
export const bookings = sqliteTable("bookings", {
  id: text("id").primaryKey(),
  facilityId: text("facility_id").notNull(),
  organizationId: text("organization_id"),
  title: text("title").notNull(),
  contactName: text("contact_name"),
  contactEmail: text("contact_email"),
  contactPhone: text("contact_phone"),
  startsAt: text("starts_at").notNull(), // ISO datetime
  endsAt: text("ends_at").notNull(),
  status: text("status", {
    enum: [
      "forespoergsel",
      "afventer_godkendelse",
      "reserveret",
      "bekraeftet",
      "betalt",
      "aflyst",
      "flyttet",
      "afvist",
      "midlertidig",
    ],
  })
    .notNull()
    .default("forespoergsel"),
  seasonGroupId: text("season_group_id"), // grupperer gentagne sæsonbookinger
  recurrenceRule: text("recurrence_rule", { mode: "json" }).$type<{
    freq: "weekly";
    weekday: number; // 0=søndag..6=lørdag
    until: string; // ISO dato
  } | null>(),
  price: real("price").default(0),
  paymentStatus: text("payment_status", {
    enum: ["ikke_paakraevet", "afventer", "betalt", "annulleret", "refunderet"],
  }).default("ikke_paakraevet"),
  accessCode: text("access_code"),
  // Ekstra notifikationsmodtager tilføjet af en forening ved booking via
  // foreningsportalen - fremtidige aflysninger/flytninger sendes til BÅDE
  // denne og den registrerede kontaktmail (contactEmail/foreningens mail).
  extraEmail: text("extra_email"),
  // "VIGTIG/KAMP": mange foreninger bruger deres faste ugentlige
  // sæsontræningstid som kampdag i stedet for almindelig træning en given
  // uge - vigtigt at kunne se med det samme i kalenderen, da en aflysning af
  // en kamp (i modsætning til en almindelig træning) kan udløse en bøde til
  // klubben fra forbundet (Martin). Sættes pr. booking-forekomst, ikke pr.
  // sæson som helhed, da det typisk kun er ÉN bestemt uge der bliver en
  // kampdag. Se IMPORTANT_ACCENT_CLASS/IMPORTANT_BADGE_* i statusLabels.ts.
  important: integer("important", { mode: "boolean" }).default(false),
  // Aflysningslisten på hjemmesiden (/aflysninger): sættes når personalet
  // aflyser en booking UDEN "silent" (dvs. en rigtig aflysning, ikke
  // oprydning af demodata). cancelReason er en valgfri tekst der vises på
  // listen (fx "Håndboldkamp"). Begge nullable.
  cancelledAt: text("cancelled_at"),
  cancelReason: text("cancel_reason"),
  // Aflysningslisten: når en forenings booking FLYTTES (anden facilitet/tid),
  // huskes den oprindelige placering her, så listen kan vise "flyttet til ..."
  // i stedet for "aflyst" på det oprindelige tidspunkt. Alle nullable.
  movedFromFacilityId: text("moved_from_facility_id"),
  movedFromStartsAt: text("moved_from_starts_at"),
  movedFromEndsAt: text("moved_from_ends_at"),
  // Lysniveau i hallen i lux (400/700/1000) - sendes til CTS via /api/cts/status.
  // Nullable: ingen værdi = standardniveauet 400 (se src/lib/lightLevels.ts).
  lightLevel: integer("light_level"),
  // Rabatkode brugt ved en privatbooking via portalen (se discount_codes).
  discountCode: text("discount_code"),
  // Grupperer flere bookinger oprettet SAMTIDIG som én bestilling af
  // indbyrdes ombyttelige ressourcer (fx 2 pickleball-/badmintonbaner booket
  // på én gang via den offentlige portal, se bookableGroupLabel på
  // facilities og /api/portal/book-group) - hver facilitet får stadig sin
  // egen bookingrække (så kalenderen viser den rigtige, konkrete bane pr.
  // række), men de deler samme betaling og adgangskode. NULL for almindelige
  // enkeltbookinger.
  multiBookingGroupId: text("multi_booking_group_id"),
  notes: text("notes"),
  source: text("source", {
    enum: ["manuel", "mail", "portal", "pedel", "saesonimport", "aflysningsliste"],
  }).default("manuel"),
  createdBy: text("created_by"),
  createdAt: text("created_at").default(sql`CURRENT_TIMESTAMP`),
  updatedAt: text("updated_at").default(sql`CURRENT_TIMESTAMP`),
}, (t) => [
  // Indekser til de hyppige tidsinterval-opslag (kalender, konflikttjek) - se src/lib/conflicts.ts.
  index("bookings_starts_at_idx").on(t.startsAt),
  index("bookings_facility_starts_idx").on(t.facilityId, t.startsAt),
]);

export const bookingsRelations = relations(bookings, ({ one }) => ({
  facility: one(facilities, {
    fields: [bookings.facilityId],
    references: [facilities.id],
  }),
  organization: one(organizations, {
    fields: [bookings.organizationId],
    references: [organizations.id],
  }),
}));

// ---------------------------------------------------------------------------
// Bookingindbakke: rå mails der skal fortolkes
// ---------------------------------------------------------------------------
export const bookingRequests = sqliteTable("booking_requests", {
  id: text("id").primaryKey(),
  rawText: text("raw_text").notNull(),
  sourceEmail: text("source_email"),
  type: text("type", { enum: ["saeson", "enkelt"] }).notNull(),
  parsedOrganizationName: text("parsed_organization_name"),
  parsedContactName: text("parsed_contact_name"),
  parsedContactEmail: text("parsed_contact_email"),
  parsedContactPhone: text("parsed_contact_phone"),
  matchedOrganizationId: text("matched_organization_id"),
  status: text("status", {
    enum: ["ny", "behandlet", "afsluttet"],
  })
    .notNull()
    .default("ny"),
  aiSummary: text("ai_summary"),
  createdAt: text("created_at").default(sql`CURRENT_TIMESTAMP`),
});

// Hver linje er ét bookingønske udtrukket af mailen
export const bookingRequestLines = sqliteTable("booking_request_lines", {
  id: text("id").primaryKey(),
  requestId: text("request_id").notNull(),
  weekdayText: text("weekday_text"), // "Mandag" osv. som skrevet i mailen
  weekday: integer("weekday"), // 0-6, udledt
  startTime: text("start_time").notNull(), // "16:00"
  endTime: text("end_time").notNull(),
  singleDate: text("single_date"), // for enkeltbookinger
  periodStart: text("period_start"), // for sæsonbookinger
  periodEnd: text("period_end"),
  facilityText: text("facility_text"), // rå tekst ("Hal 1")
  facilityId: text("facility_id"), // matchet facilitet
  comment: text("comment"),
  status: text("status", {
    enum: ["ledig", "konflikt", "godkendt", "afvist", "flyttet"],
  })
    .notNull()
    .default("ledig"),
  conflictBookingId: text("conflict_booking_id"),
  resultingBookingId: text("resulting_booking_id"),
});

// ---------------------------------------------------------------------------
// Konfliktlog
// ---------------------------------------------------------------------------
export const conflictLogs = sqliteTable("conflict_logs", {
  id: text("id").primaryKey(),
  requestLineId: text("request_line_id"),
  newBookingId: text("new_booking_id"),
  existingBookingId: text("existing_booking_id").notNull(),
  resolution: text("resolution", {
    enum: ["uafklaret", "afvist_ny", "overtaget", "flyttet_eksisterende"],
  })
    .notNull()
    .default("uafklaret"),
  generatedMessage: text("generated_message"),
  resolvedBy: text("resolved_by"),
  resolvedAt: text("resolved_at"),
  createdAt: text("created_at").default(sql`CURRENT_TIMESTAMP`),
});

// ---------------------------------------------------------------------------
// Anmodninger om aflysning/flytning fra foreningsportalen: når en forening
// forsøger at booke en tid, der allerede er optaget af en anden forening,
// bliver de IKKE bare blokeret - de kan i stedet sende en anmodning. Under
// /anmodninger kan personalet godkende eller afvise. Ved godkendelse
// aflyses de(n) konflikterende booking(er) (den forening får automatisk en
// aflysningsmail, som ved enhver anden aflysning), og der oprettes en ny
// booking til den anmodende forening (som får en bekræftelsesmail). Ved
// afvisning ændres intet ved den eksisterende booking, og kun den
// anmodende forening får besked - se PATCH i
// src/app/api/reschedule-requests/[id]/route.ts.
// ---------------------------------------------------------------------------
export const rescheduleRequests = sqliteTable("reschedule_requests", {
  id: text("id").primaryKey(),
  organizationId: text("organization_id").notNull(),
  facilityIds: text("facility_ids", { mode: "json" }).$type<string[]>().notNull(),
  startsAt: text("starts_at").notNull(),
  endsAt: text("ends_at").notNull(),
  extraEmail: text("extra_email"),
  notes: text("notes"),
  // De bookinger der konflikterede med det ønskede tidsrum, da anmodningen
  // blev sendt - til visning for personalet. Selve godkendelsen tjekker
  // konflikter igen på godkendelsestidspunktet, i tilfælde af at situationen
  // har ændret sig (fx hvis personalet allerede selv har flyttet den anden
  // booking manuelt).
  conflictingBookingIds: text("conflicting_booking_ids", { mode: "json" }).$type<string[]>().notNull(),
  status: text("status", { enum: ["afventer", "godkendt", "afvist"] })
    .notNull()
    .default("afventer"),
  // Type af anmodning. NULL/"tid" = en forening beder om en optaget TID (det
  // oprindelige flow, se /api/portal/request-reschedule). "aflysning" = en
  // forening beder om at få en eksisterende booking/sæson AFLYST (se
  // /api/portal/request-cancellation) - her indeholder `conflictingBookingIds`
  // de bookinger der aflyses ved godkendelse, og `cancelScope`/`seasonGroupId`
  // beskriver hvad der er bedt om. Alle tre er nullable (ældre rækker har dem ikke).
  kind: text("kind"),
  cancelScope: text("cancel_scope"), // "alt" | "fra_dato" | "enkelt"
  seasonGroupId: text("season_group_id"),
  decidedAt: text("decided_at"),
  createdAt: text("created_at").default(sql`CURRENT_TIMESTAMP`),
});

// ---------------------------------------------------------------------------
// Betalinger
// ---------------------------------------------------------------------------
export const payments = sqliteTable("payments", {
  id: text("id").primaryKey(),
  bookingId: text("booking_id").notNull(),
  amount: real("amount").notNull(),
  vat: real("vat").default(0),
  discount: real("discount").default(0),
  status: text("status", {
    enum: ["afventer", "betalt", "annulleret", "refunderet"],
  })
    .notNull()
    .default("afventer"),
  provider: text("provider").default("ikke_valgt"),
  providerRef: text("provider_ref"),
  createdAt: text("created_at").default(sql`CURRENT_TIMESTAMP`),
});

// ---------------------------------------------------------------------------
// Adgangskoder
// ---------------------------------------------------------------------------
export const accessCodes = sqliteTable("access_codes", {
  id: text("id").primaryKey(),
  bookingId: text("booking_id").notNull(),
  facilityId: text("facility_id").notNull(),
  // Hvilken fysisk kodedør denne kode gælder for (matcher weAccessDoorId på
  // facilities, fx "traeningshallen") - IKKE nødvendigvis samme værdi som
  // facilityId, da flere faciliteter (fx alle badmintonbanerne) deler samme
  // dør. Bruges til at finde ledige koder i door_code_pool - se
  // assignPoolCode() i src/lib/accessCodes.ts. Kan være NULL for koder
  // oprettet før dette felt blev tilføjet.
  doorId: text("door_id"),
  // WeAccess' id for den "visit" (tidsbegrænsede PIN-kode) der ligger på
  // selve låsen - bruges til at flytte/spærre koden, se src/lib/weaccess.ts.
  // NULL for koder fra den faste kodepulje (der ikke er knyttet til nogen
  // visit) og for koder oprettet før WeAccess-integrationen. Nullable af
  // hensyn til db:push på en database med eksisterende rækker.
  weAccessVisitId: text("we_access_visit_id"),
  code: text("code").notNull(),
  validFrom: text("valid_from").notNull(),
  validTo: text("valid_to").notNull(),
  active: integer("active", { mode: "boolean" }).default(true),
  usageLog: text("usage_log", { mode: "json" }).$type<
    { at: string; event: string }[]
  >().default(sql`'[]'`),
  createdAt: text("created_at").default(sql`CURRENT_TIMESTAMP`),
});

// ---------------------------------------------------------------------------
// Dørkode-pulje: WeAccess (og tilsyneladende heller ikke andre undersøgte
// låsefabrikater som TTLock, medmindre man selv anskaffer ekstra gateway-
// hardware og et udviklerabonnement) tilbyder ikke en brugbar måde at sende
// en NY kode automatisk til selve låsen. Løsningen (Martins forslag) er i
// stedet et fast sæt koder, som personalet ÉN gang taster direkte ind i den
// fysiske kodelås/kodetastatur (langt de fleste kodelåse understøtter i
// forvejen adskillige faste brugerkoder, uafhængigt af om der findes noget
// "smart"/API-lag ovenpå). Systemet holder derefter selv styr på HVEM der
// har hvilken kode hvornår, ved kun at tildele en kode fra puljen når den
// ikke allerede er i brug af en anden aktiv booking i et overlappende
// tidsrum på samme dør. UDFASET: puljen bruges ikke længere (kun WeAccess),
// tabellen står kun tilbage for at undgå en migrering.
//
// Koderne er bevidst FASTE (skrevet direkte i src/db/seed.ts, ikke
// genereret tilfældigt ved hver deploy) - ellers ville de koder systemet
// viser til gæsterne ikke længere stemme med det, der rent fysisk står
// programmeret i låsen.
// ---------------------------------------------------------------------------
export const doorCodePool = sqliteTable("door_code_pool", {
  id: text("id").primaryKey(),
  doorId: text("door_id").notNull(), // matcher weAccessDoorId, fx "traeningshallen"
  code: text("code").notNull(),
  createdAt: text("created_at").default(sql`CURRENT_TIMESTAMP`),
});

// ---------------------------------------------------------------------------
// Infoskærme
// ---------------------------------------------------------------------------
export const infoScreens = sqliteTable("info_screens", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  location: text("location"),
  facilityIds: text("facility_ids", { mode: "json" }).$type<string[]>().default(
    sql`'[]'`
  ),
  // Faciliteter der ALTID vises på denne skærm, også selvom de ikke har
  // nogen booking i dag (fx "Ledig hele dagen") - fx de tre store haller på
  // oversigtsskærmen. Faciliteter der er i `facilityIds` (eller alle, hvis
  // `facilityIds` er tom) men IKKE i `pinnedFacilityIds`, vises kun på
  // skærmen de dage, hvor de rent faktisk har en booking - så skærmen ikke
  // skal bruge plads (og risikere at skulle scrolle, hvilket ikke er muligt
  // på en fastmonteret infoskærm) på tomme lokaler. Se /api/screens/[id].
  pinnedFacilityIds: text("pinned_facility_ids", { mode: "json" }).$type<string[]>().default(
    sql`'[]'`
  ),
  layout: text("layout", { enum: ["standard", "kompakt", "enkelt_facilitet"] })
    .notNull()
    .default("standard"),
  createdAt: text("created_at").default(sql`CURRENT_TIMESTAMP`),
});

// ---------------------------------------------------------------------------
// Notifikationsskabeloner + log
// ---------------------------------------------------------------------------
export const notificationTemplates = sqliteTable("notification_templates", {
  id: text("id").primaryKey(),
  type: text("type", {
    enum: [
      "bekraeftelse",
      "aflysning",
      "aendring",
      "paamindelse",
      "betalingskvittering",
      "adgangskode",
      "konflikt",
      "afvisning",
    ],
  }).notNull(),
  subject: text("subject").notNull(),
  body: text("body").notNull(),
});

export const notificationLog = sqliteTable("notification_log", {
  id: text("id").primaryKey(),
  bookingId: text("booking_id"),
  type: text("type").notNull(),
  recipient: text("recipient"),
  subject: text("subject"),
  body: text("body"),
  sentAt: text("sent_at").default(sql`CURRENT_TIMESTAMP`),
  // "simuleret" (ingen mailudbyder sat), "sendt" eller "fejlet" - se src/lib/mailer.ts.
  // Nullable: ældre rækker har ingen værdi (blev kun logget, aldrig sendt).
  deliveryStatus: text("delivery_status"),
  deliveryError: text("delivery_error"),
});

// ---------------------------------------------------------------------------
// Dagsnoter: fritekst-noter knyttet til en bestemt dato (fx "Tekniker kommer
// til ventilationen kl. 10" eller "Brandøvelse i Fit og Sund") - vises både i
// kalenderen og i pedelvisningen, uafhængigt af de almindelige bookinger, så
// personalet/pedellerne kan skrive og se praktiske beskeder der ikke i sig
// selv er en booking af en facilitet. Der kan sagtens være flere noter på
// samme dato.
// ---------------------------------------------------------------------------
export const dayNotes = sqliteTable("day_notes", {
  id: text("id").primaryKey(),
  date: text("date").notNull(), // "YYYY-MM-DD"
  text: text("text").notNull(),
  createdBy: text("created_by"),
  createdAt: text("created_at").default(sql`CURRENT_TIMESTAMP`),
});

// ---------------------------------------------------------------------------
// Audit log (bookinghistorik på tværs af hele systemet)
// ---------------------------------------------------------------------------
export const auditLog = sqliteTable("audit_log", {
  id: text("id").primaryKey(),
  entityType: text("entity_type").notNull(),
  entityId: text("entity_id").notNull(),
  action: text("action").notNull(),
  actorName: text("actor_name"),
  detail: text("detail"),
  createdAt: text("created_at").default(sql`CURRENT_TIMESTAMP`),
});

// ---------------------------------------------------------------------------
// Rabatkoder (privatbooking via portalen)
// ---------------------------------------------------------------------------
// Fx "SOMMERHUS-SOLHYTTEN" (gratis spil til sommerhusgæster) eller en
// præmiekode. percentOff = 100 giver gratis booking (ingen betaling, dørkode
// med det samme). amountOff = fast beløb i kr. maxUses tom = ubegrænset.
// validFrom/validUntil er datoer (YYYY-MM-DD) for hvornår KODEN kan indløses.
export const discountCodes = sqliteTable("discount_codes", {
  id: text("id").primaryKey(),
  code: text("code").notNull().unique(), // gemmes med STORE bogstaver
  label: text("label"),
  percentOff: real("percent_off"),
  amountOff: real("amount_off"),
  maxUses: integer("max_uses"),
  usedCount: integer("used_count").notNull().default(0),
  validFrom: text("valid_from"),
  validUntil: text("valid_until"),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  createdAt: text("created_at").default(sql`CURRENT_TIMESTAMP`),
});

// Engangskoder til foreningsportalens login (mail + 6-cifret kode). Koden gemmes kun som hash.
export const portalLoginCodes = sqliteTable("portal_login_codes", {
  id: text("id").primaryKey(),
  email: text("email").notNull(),
  codeHash: text("code_hash").notNull(),
  expiresAt: integer("expires_at").notNull(), // unix-sekunder
  attempts: integer("attempts").notNull().default(0),
  createdAt: integer("created_at").notNull(), // unix-sekunder
});

// ---------------------------------------------------------------------------
// Winkas-log (plan B uden API): hvad skal bookes/ændres/aflyses manuelt i Winkas
// ---------------------------------------------------------------------------
// winkas_sync husker, hvilken udgave af en booking der sidst blev trukket i en
// log (facilitet + tid). Ud fra den kan næste log vise præcis hvad der er NYT,
// FLYTTET (gammel -> ny tid) eller AFLYST siden sidst. Tabellerne oprettes af
// src/lib/winkasLog.ts ved første brug (CREATE TABLE IF NOT EXISTS).
export const appSettings = sqliteTable("app_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

export const winkasSync = sqliteTable("winkas_sync", {
  bookingId: text("booking_id").primaryKey(),
  facilityId: text("facility_id").notNull(),
  startsAt: text("starts_at").notNull(),
  endsAt: text("ends_at").notNull(),
  exportId: text("export_id"),
  exportedAt: text("exported_at"),
});

export const winkasExports = sqliteTable("winkas_exports", {
  id: text("id").primaryKey(),
  createdAt: text("created_at").default(sql`CURRENT_TIMESTAMP`),
  createdBy: text("created_by"),
  newCount: integer("new_count").default(0),
  movedCount: integer("moved_count").default(0),
  cancelledCount: integer("cancelled_count").default(0),
  csv: text("csv").notNull(),
});
