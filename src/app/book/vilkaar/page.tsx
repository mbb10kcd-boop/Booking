import { COMPANY } from "@/lib/company";

export const metadata = { title: "Handelsbetingelser - Djurslands Bank GRENAA ARENA" };

/**
 * Handelsbetingelser for onlinebooking og -betaling (Nets/Nexi kræver et link hertil).
 * Teksten følger dokumentet "Handelsbetingelser - Djurslands Bank GRENAA ARENA (online booking)".
 * Ændres teksten her, så ret også dokumentet - det er det, Nets har fået.
 */
export default function VilkaarPage() {
  const h2 = "font-semibold text-slate-900 text-base";
  return (
    <div className="min-h-screen bg-gradient-to-b from-blue-50 to-white flex justify-center px-4 py-8 md:py-14">
      <div className="w-full max-w-2xl rounded-3xl border border-slate-200 bg-white p-6 md:p-8 shadow-sm space-y-6 text-sm text-slate-700 leading-relaxed">
        <div>
          <div className="text-blue-600 font-semibold text-xs uppercase tracking-wide">{COMPANY.name}</div>
          <h1 className="text-2xl font-bold text-slate-900 mt-1">Handelsbetingelser</h1>
        </div>

        <section className="space-y-2">
          <h2 className={h2}>1. Sælger</h2>
          <p>Disse betingelser gælder for køb af leje af baner og haller på booking.grenaaic.dk. Sælger er:</p>
          <ul className="list-disc pl-5 space-y-0.5">
            <li>{COMPANY.name} (Grenaa Idrætscenter)</li>
            <li>Adresse: {COMPANY.address}</li>
            <li>CVR-nr.: {COMPANY.cvr}</li>
            <li>Telefon: {COMPANY.phone}</li>
            <li>E-mail: {COMPANY.email}</li>
          </ul>
          <p>I betingelserne betyder &quot;vi&quot; sælger og &quot;du&quot; den, der bestiller.</p>
        </section>

        <section className="space-y-2">
          <h2 className={h2}>2. Hvad du køber</h2>
          <p>
            Du køber ret til at bruge en bestemt bane eller hal i et bestemt tidsrum. Du vælger selv dato, starttidspunkt
            og varighed, før du betaler. Der sælges ikke fysiske varer.
          </p>
          <ul className="list-disc pl-5 space-y-1">
            <li>
              <strong>Pickleball-/badmintonbaner (bane 1-6):</strong> Du kan booke 1 time, 1½ time eller 2 timer ad
              gangen mellem kl. 07.00 og 23.00, op til 30 dage frem. Du kan booke flere baner i samme bestilling.
            </li>
            <li>
              <strong>Hele hallen:</strong> Hele Træningshallen eller Opvisningshallen kan lejes til private
              arrangementer og aktiviteter. Tidsrum og pris vises før betaling.
            </li>
          </ul>
          <p>Udstyr (net, pickleballbat og pickleballbolde) følger med, så længe lager haves.</p>
        </section>

        <section className="space-y-2">
          <h2 className={h2}>3. Priser og moms</h2>
          <p>
            Alle priser er i danske kroner og vises, før du betaler. Den samlede pris står i bestillingen. Der lægges
            ingen gebyrer oveni.
          </p>
          <table className="w-full border-collapse">
            <thead>
              <tr className="border-b border-slate-300 text-left text-slate-900">
                <th className="py-1.5 pr-3 font-semibold">Ydelse</th>
                <th className="py-1.5 font-semibold">Pris</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-b border-slate-200">
                <td className="py-1.5 pr-3">Pickleball-/badmintonbane</td>
                <td className="py-1.5">80 kr. pr. time pr. bane</td>
              </tr>
              <tr className="border-b border-slate-200">
                <td className="py-1.5 pr-3">Hele hallen</td>
                <td className="py-1.5">480 kr. pr. time</td>
              </tr>
            </tbody>
          </table>
          <p>Priserne er inkl. moms. Vi kan ændre priserne; prisen på en gennemført bestilling ændres ikke bagefter.</p>
        </section>

        <section className="space-y-2">
          <h2 className={h2}>4. Bestilling og aftalens indgåelse</h2>
          <p>
            Du bestiller ved at vælge bane eller hal og tidspunkt på booking.grenaaic.dk, indtaste navn, e-mail og
            telefonnummer og gennemføre betalingen. Aftalen er først indgået, når betalingen er gennemført, og du har
            fået en bekræftelse på skærmen og i en e-mail.
          </p>
          <p>
            Mens du betaler, holder vi tiden reserveret til dig i 45 minutter. Gennemføres betalingen ikke inden da,
            frigives tiden automatisk, og der trækkes ingen penge. Du skal være mindst 18 år for at bestille.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className={h2}>5. Betaling</h2>
          <p>
            Du betaler med Dankort eller MobilePay. Betalingen sker over en sikker betalingsside hos Nexi Nets (Nets
            Easy). Beløbet trækkes, når du gennemfører betalingen. Dine kortoplysninger indtastes kun hos Nexi og gemmes
            ikke af os.
          </p>
          <p>Vi sender en kvittering med pris, tidspunkt og sted til den e-mail, du har oplyst.</p>
        </section>

        <section className="space-y-2">
          <h2 className={h2}>6. Adgang til lokalet og levering</h2>
          <p>
            Ydelsen leveres på det tidspunkt, du har booket, i Grenaa Idrætscenter. Straks efter betalingen får du en
            dørkode på skærmen og i en bekræftelsesmail. Koden åbner døren 15 minutter før din starttid og virker kun i
            det tidsrum, du har booket. Du må ikke give koden videre til andre end dem, der deltager i din booking.
          </p>
          <p>
            Hvis du ikke får din kode, eller den ikke virker, så kontakt os på telefon {COMPANY.phone}. Du skal selv
            møde op til tiden, og tiden forlænges ikke, hvis du kommer for sent.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className={h2}>7. Fortrydelsesret</h2>
          <p>
            Du har ikke den almindelige 14 dages fortrydelsesret, når du booker en bane eller hal.
            Forbrugeraftaleloven undtager aftaler om fritidsaktiviteter, som gælder et bestemt tidspunkt (§ 18, stk. 2).
            Din booking gælder en bestemt dato og tid, og du kan derfor ikke fortryde købet bare ved at skifte mening.
            Du kan i stedet afbestille efter reglerne i punkt 8.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className={h2}>8. Afbestilling, ændring og aflysning</h2>
          <p>
            <strong>Afbestilling fra dig:</strong> Du kan afbestille eller flytte din booking, hvis vi får besked senest
            24 timer før starttidspunktet. Du får da hele beløbet tilbage. Afbestiller du senere, eller møder du ikke
            op, får du ikke pengene tilbage. Skriv til mb@grenaa-ic.dk med navn, dato og tidspunkt.
          </p>
          <p>
            <strong>Aflysning fra os:</strong> Hvis vi må aflyse din booking, fx på grund af driftsforstyrrelser, nedbrud
            eller force majeure, får du hele beløbet tilbage, eller du kan flytte tiden til et andet ledigt tidspunkt.
            Vi giver besked så hurtigt som muligt.
          </p>
          <p>
            <strong>Tilbagebetaling:</strong> Vi betaler tilbage til det kort eller den MobilePay-konto, du betalte med,
            normalt inden for 14 dage.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className={h2}>9. Brug af lokalerne og ansvar</h2>
          <p>
            Du skal bruge lokalerne ordentligt og følge husordenen og personalets anvisninger. Brug rene indendørssko,
            forlad lokalet i ryddelig stand, og stop ved den aftalte sluttid.
          </p>
          <p>
            Du hæfter for skade, som du eller dem, du har med, forårsager på lokaler eller udstyr. Brug sker på eget
            ansvar. Vi er ikke ansvarlige for tab af eller skade på medbragte ting, og vi hverken kan eller vil udelukke
            ansvar, hvor loven ikke tillader det, fx ved forsæt eller grov uagtsomhed.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className={h2}>10. Misbrug og kontrolgebyr</h2>
          <p>
            Din booking giver kun ret til den bane eller hal og det tidsrum, du har bestilt og betalt for. Det er
            misbrug, hvis du fx booker én badmintonbane, men bruger hele hallen til fodbold eller anden aktivitet med
            flere deltagere, hvis du bruger flere baner eller større dele af hallen, end du har booket, eller hvis du
            bliver i lokalet ud over din sluttid. Det samme gælder, hvis du giver dørkoden videre til andre, som ikke
            deltager i din booking.
          </p>
          <p>
            Ved misbrug opkræver vi et kontrolgebyr på 750 kr. pr. tilfælde. Gebyret dækker vores ekstra arbejde og tab
            ved, at andre ikke kunne bruge lokalet, og påvirker ikke vores ret til erstatning for skade, du forårsager.
            Personalet kan bede dig stoppe eller forlade lokalet uden tilbagebetaling, og vi kan afvise fremtidige
            bestillinger fra dig ved gentagne eller grove overtrædelser. Ved at gennemføre din bestilling accepterer du
            disse betingelser.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className={h2}>11. Reklamation og klager</h2>
          <p>
            Opstår der fejl eller mangler ved din booking, fx at lokalet ikke var tilgængeligt, eller at dørkoden ikke
            virkede, så kontakt os hurtigst muligt på {COMPANY.phone}, så vi kan rette det. Du har altid de
            rettigheder, du har efter dansk lovgivning.
          </p>
          <p>
            Kan vi ikke blive enige, kan du klage til Center for Klageløsning (Forbrugerklagenævnet), Nævnenes Hus,
            Toldboden 2, 8800 Viborg, via naevneneshus.dk. Klager du, skal du først have rettet henvendelse til os.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className={h2}>12. Persondata</h2>
          <p>
            Vi er dataansvarlige for de oplysninger, du giver os. Vi behandler dit navn, din e-mail, dit telefonnummer
            og oplysninger om din booking og betaling for at gennemføre aftalen, sende bekræftelse og dørkode, håndtere
            betaling og tilbagebetaling og overholde bogføringsloven. Retsgrundlaget er aftalen med dig og vores retlige
            forpligtelser.
          </p>
          <p>
            Oplysningerne deles kun med dem, der er nødvendige for købet: Nexi Nets (betaling), WeAccess (dørkoden) og
            vores e-mail- og driftsleverandører. Vi sælger ikke dine oplysninger. Bogføringsmateriale gemmer vi i 5 år
            efter regnskabsårets udløb, øvrige oplysninger kun så længe, som der er brug for dem.
          </p>
          <p>
            Du kan bede om indsigt i, rettelse eller sletning af dine oplysninger og gøre indsigelse ved at kontakte os
            på {COMPANY.email}. Du kan klage til Datatilsynet (datatilsynet.dk).
          </p>
        </section>

        <section className="space-y-2">
          <h2 className={h2}>13. Lovvalg og værneting</h2>
          <p>
            Aftalen er underlagt dansk ret. Bor du i et andet EU-land, gælder de obligatoriske
            forbrugerbeskyttelsesregler i dit eget land også. Opstår der en tvist, som ikke kan løses mellem os,
            afgøres den ved de danske domstole.
          </p>
        </section>
      </div>
    </div>
  );
}
