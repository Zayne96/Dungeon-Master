/**
 * Turn reminders. Registers the service worker and signs this device up for
 * Web Push from the game server, per table and per hero. Browsers only allow
 * this on secure pages (https, or localhost).
 */
import type { TableMeta } from "./tables";

export function registerServiceWorker() {
  if (!("serviceWorker" in navigator) || !window.isSecureContext) return;
  if (!location.protocol.startsWith("http")) return;
  // Embedded previews (an iframe) are left alone.
  if (window.top !== window.self) return;
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {
      /* a sandboxed preview cannot register one; the app works without it */
    });
  });
}

export type PushSupport = "ready" | "insecure" | "unsupported" | "denied";

export function pushSupport(): PushSupport {
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window))
    return "unsupported";
  if (!window.isSecureContext) return "insecure";
  if (Notification.permission === "denied") return "denied";
  return "ready";
}

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const pad = "=".repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob((base64url + pad).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

const flagKey = (meta: TableMeta) => `dd.push.${meta.id}`;

export function isSubscribed(meta: TableMeta): boolean {
  return localStorage.getItem(flagKey(meta)) === "1";
}

/** Asks permission, subscribes, and tells the server which heroes this device plays. */
export async function subscribeToTurns(meta: TableMeta): Promise<void> {
  if (!meta.server || !meta.remoteId) throw new Error("Reminders need a game server table.");
  const support = pushSupport();
  if (support === "insecure")
    throw new Error(
      "Your browser only allows reminders on a secure (https) address. See the Library for how to set that up.",
    );
  if (support === "unsupported") throw new Error("This browser cannot show reminders.");
  if ((await Notification.requestPermission()) !== "granted")
    throw new Error("Notifications were not allowed.");
  const { publicKey } = (await (await fetch(`${meta.server}/api/push`)).json()) as {
    publicKey: string | null;
  };
  if (!publicKey) throw new Error("The game server has reminders switched off.");
  const reg = await navigator.serviceWorker.ready;
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: keyBytes(publicKey),
    }));
  const res = await fetch(`${meta.server}/api/campaigns/${meta.remoteId}/subscribe`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ characterIds: meta.heroIds, subscription: sub.toJSON() }),
  });
  if (!res.ok) throw new Error("The game server would not take the sign-up.");
  localStorage.setItem(flagKey(meta), "1");
}

export async function unsubscribeFromTurns(meta: TableMeta): Promise<void> {
  localStorage.removeItem(flagKey(meta));
  if (!meta.server || !meta.remoteId || !("serviceWorker" in navigator)) return;
  const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
  if (!sub) return;
  await fetch(`${meta.server}/api/campaigns/${meta.remoteId}/unsubscribe`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ endpoint: sub.endpoint }),
  }).catch(() => {});
}
