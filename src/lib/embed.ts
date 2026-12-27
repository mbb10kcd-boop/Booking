/**
 * Hjælpefunktioner til når bookingportalen er indlejret (iframe) på hjemmesiden.
 * Nexis betalingsside kan ikke vises i en iframe (og MobilePay skal kunne skifte til appen),
 * så betalingen skal altid åbnes i hele browservinduet - ikke inde i den lille ramme.
 */

export const EMBED_MESSAGE_SOURCE = "gic-booking";

/** Er siden vist inde i en anden side (fx hjemmesiden)? */
export function isEmbedded(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.self !== window.top;
  } catch {
    return true; // adgang til window.top blokeret = vi er i en iframe på et andet domæne
  }
}

/**
 * Går til en adresse i hele browservinduet. Uden for en iframe er det et almindeligt
 * sideskift. I en iframe beder vi først hjemmesidens indlejringsscript (embed.js) om at
 * gøre det, og prøver derefter selv at navigere hele vinduet.
 */
export function navigateTopLevel(url: string): void {
  if (!isEmbedded()) {
    window.location.href = url;
    return;
  }
  try {
    window.parent.postMessage({ source: EMBED_MESSAGE_SOURCE, type: "redirect", url }, "*");
  } catch {
    /* ingen modtager */
  }
  // Hvis siden ikke er forladt efter et øjeblik (almindelig iframe uden script), så prøv selv.
  window.setTimeout(() => {
    try {
      window.top!.location.href = url;
    } catch {
      window.open(url, "_blank", "noopener");
    }
  }, 500);
}
