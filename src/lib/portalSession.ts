// Login-token til foreningsportalen (/book/forening). BEVIDST adskilt fra personalets
// session (src/lib/session.ts): en anden signeringsnøgle (SESSION_SECRET + ":portal")
// og et andet token-format, så et foreningstoken aldrig kan bruges som personale-login.
// Tokenet gemmes i browseren og sendes som "Authorization: Bearer ..." (ikke som cookie),
// så det også virker, når portalen ligger indlejret i en iframe på Mono.

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export const PORTAL_TOKEN_MAX_AGE_SECONDS = 60 * 60 * 24 * 14; // 14 dage

export interface PortalPayload {
  kind: "portal";
  email: string; // små bogstaver
  exp: number; // unix-sekunder
}

function getSecret(): string {
  const secret = process.env.SESSION_SECRET;
  const base = secret && secret.length > 0 ? secret : "usikker-lokal-udviklings-noegle-ikke-til-produktion";
  return base + ":portal";
}

function toBase64Url(bytes: Uint8Array<ArrayBuffer>): string {
  let str = "";
  for (let i = 0; i < bytes.length; i++) str += String.fromCharCode(bytes[i]);
  return btoa(str).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(value: string): Uint8Array<ArrayBuffer> {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/");
  const withPadding = padded + "=".repeat((4 - (padded.length % 4)) % 4);
  const str = atob(withPadding);
  const bytes = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) bytes[i] = str.charCodeAt(i);
  return bytes;
}

async function getKey(): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", encoder.encode(getSecret()), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
    "verify",
  ]);
}

export async function createPortalToken(email: string, maxAgeSeconds: number = PORTAL_TOKEN_MAX_AGE_SECONDS): Promise<string> {
  const payload: PortalPayload = {
    kind: "portal",
    email: email.trim().toLowerCase(),
    exp: Math.floor(Date.now() / 1000) + maxAgeSeconds,
  };
  const payloadPart = toBase64Url(encoder.encode(JSON.stringify(payload)));
  const sig = await crypto.subtle.sign("HMAC", await getKey(), encoder.encode(payloadPart));
  return `${payloadPart}.${toBase64Url(new Uint8Array(sig) as Uint8Array<ArrayBuffer>)}`;
}

export async function verifyPortalToken(token: string | undefined | null): Promise<PortalPayload | null> {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  try {
    const ok = await crypto.subtle.verify("HMAC", await getKey(), fromBase64Url(parts[1]), encoder.encode(parts[0]));
    if (!ok) return null;
    const payload = JSON.parse(decoder.decode(fromBase64Url(parts[0]))) as PortalPayload;
    if (payload.kind !== "portal" || typeof payload.email !== "string" || typeof payload.exp !== "number") return null;
    if (payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}
