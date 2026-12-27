import { EmbedBridge } from "@/components/EmbedBridge";

/** Aflysningslisten indlejres også på hjemmesiden. */
export default function AflysningerLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <EmbedBridge />
    </>
  );
}
