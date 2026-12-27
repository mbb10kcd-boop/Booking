"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { EMBED_MESSAGE_SOURCE, isEmbedded } from "@/lib/embed";

/**
 * Gør de offentlige sider pæne, når de vises i en iframe på hjemmesiden:
 *  - fjerner "fuld skærmhøjde" og baggrund, så siden falder ind i hjemmesidens layout
 *  - melder sin højde til hjemmesiden (embed.js), så rammen vokser/skrumper med indholdet
 *  - melder sideskift, så hjemmesiden kan scrolle op til toppen af rammen
 * Uden for en iframe gør komponenten ingenting.
 */
export function EmbedBridge() {
  const pathname = usePathname();

  useEffect(() => {
    if (!isEmbedded()) return;
    document.documentElement.classList.add("gic-embedded");
    const style = document.createElement("style");
    style.setAttribute("data-gic-embed", "1");
    style.textContent = `
      html.gic-embedded, html.gic-embedded body { height: auto !important; min-height: 0 !important; background: transparent !important; }
      html.gic-embedded .min-h-screen { min-height: 0 !important; background: transparent !important; padding-top: 8px !important; padding-bottom: 8px !important; }
    `;
    document.head.appendChild(style);

    let last = 0;
    const post = (type: string, extra: Record<string, unknown> = {}) => {
      try {
        window.parent.postMessage({ source: EMBED_MESSAGE_SOURCE, type, ...extra }, "*");
      } catch {
        /* ingen modtager */
      }
    };
    const sendHeight = () => {
      const h = Math.ceil(document.body.getBoundingClientRect().height);
      if (h > 0 && h !== last) {
        last = h;
        post("height", { height: h });
      }
    };
    const ro = new ResizeObserver(sendHeight);
    ro.observe(document.body);
    sendHeight();
    const timer = window.setInterval(sendHeight, 1000); // sikkerhedsnet, fx efter billeder/skrifttyper
    return () => {
      ro.disconnect();
      window.clearInterval(timer);
      style.remove();
      document.documentElement.classList.remove("gic-embedded");
    };
  }, []);

  useEffect(() => {
    if (!isEmbedded()) return;
    try {
      window.parent.postMessage({ source: EMBED_MESSAGE_SOURCE, type: "navigated", path: pathname }, "*");
    } catch {
      /* ingen modtager */
    }
  }, [pathname]);

  return null;
}
