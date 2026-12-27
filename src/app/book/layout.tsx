import { EmbedBridge } from "@/components/EmbedBridge";

/** Fælles for hele den offentlige bookingportal: gør den klar til at kunne indlejres på hjemmesiden. */
export default function BookLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <EmbedBridge />
    </>
  );
}
