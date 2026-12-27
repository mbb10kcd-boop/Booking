import { NextRequest } from "next/server";
import { publicBaseUrl } from "@/lib/nexi";

export const dynamic = "force-dynamic";

/**
 * Indlejringsscript til hjemmesiden (Mono). Sættes ind som:
 *
 *   <div id="gic-booking"></div>
 *   <script src="https://booking.grenaaic.dk/book/embed.js" async></script>
 *
 * Valgfrie data-attributter på script-tagget:
 *   data-page="/book"             hvilken side der vises (standard /book; fx /book/privat, /book/forening, /aflysninger)
 *   data-target="#min-boks"       hvor rammen placeres (standard: #gic-booking, ellers lige efter scriptet)
 *   data-min-height="600"         mindste højde i pixel, indtil indholdet er målt
 *
 * Scriptet opretter rammen, lader den vokse med indholdet, scroller op ved sideskift og sender kunden
 * videre til Nexis betalingsside i hele browservinduet (betalingssiden kan ikke vises inde i en ramme).
 */
export async function GET(req: NextRequest) {
  const origin = publicBaseUrl(req);
  const js = `(function () {
  var ORIGIN = ${JSON.stringify(origin)};
  var SOURCE = "gic-booking";
  var script = document.currentScript;
  function attr(name, fallback) { return (script && script.getAttribute("data-" + name)) || fallback; }

  var page = attr("page", "/book");
  if (!/^\\/(book|aflysninger)(\\/|$|\\?)/.test(page)) page = "/book";
  var minHeight = parseInt(attr("min-height", "600"), 10) || 600;

  var host = null;
  var targetSel = attr("target", "#gic-booking");
  try { host = document.querySelector(targetSel); } catch (e) { host = null; }
  if (!host) {
    host = document.createElement("div");
    if (script && script.parentNode) script.parentNode.insertBefore(host, script.nextSibling);
    else document.body.appendChild(host);
  }

  var frame = document.createElement("iframe");
  frame.src = ORIGIN + page;
  frame.title = "Book en tid - Grenaa Idrætscenter";
  frame.setAttribute("loading", "lazy");
  frame.setAttribute("scrolling", "no");
  frame.style.cssText = "width:100%;border:0;display:block;overflow:hidden;min-height:" + minHeight + "px;height:" + minHeight + "px;";
  host.appendChild(frame);

  window.addEventListener("message", function (e) {
    if (e.origin !== ORIGIN || e.source !== frame.contentWindow) return;
    var d = e.data;
    if (!d || d.source !== SOURCE) return;
    if (d.type === "height" && typeof d.height === "number") {
      frame.style.height = Math.max(d.height, 200) + "px";
    } else if (d.type === "navigated") {
      var top = frame.getBoundingClientRect().top;
      if (top < 0) window.scrollTo({ top: window.pageYOffset + top - 20, behavior: "smooth" });
    } else if (d.type === "redirect" && typeof d.url === "string" && /^https:\\/\\//i.test(d.url)) {
      window.location.href = d.url;
    }
  });
})();
`;
  return new Response(js, {
    headers: {
      "Content-Type": "application/javascript; charset=utf-8",
      "Cache-Control": "public, max-age=300",
    },
  });
}
