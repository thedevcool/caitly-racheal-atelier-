import "server-only";
import * as webpush from "web-push";
import { db } from "./db";

/**
 * Notifications from Umi (Web Push): "Umi replied" when she isn't looking at
 * the app. The signing keys (VAPID) are made once and kept in the database,
 * so there's nothing to set up. Works on Android, computers, and iPhones
 * where Umi is on the Home Screen (iOS 16.4+).
 */

type Keys = { publicKey: string; privateKey: string };

async function keys(): Promise<Keys> {
  const saved = await db.umiKV.findUnique({ where: { key: "vapid" } });
  const v = saved?.value as Keys | undefined;
  if (v?.publicKey && v.privateKey) return v;
  const made = webpush.generateVAPIDKeys();
  // two first visits at once: keep whichever was saved first
  await db.umiKV.upsert({
    where: { key: "vapid" },
    create: { key: "vapid", value: { ...made } },
    update: {},
  });
  return (await db.umiKV.findUnique({ where: { key: "vapid" } }))!.value as Keys;
}

export async function publicKey() {
  return (await keys()).publicKey;
}

export type Subscription = { endpoint: string; keys: { p256dh: string; auth: string } };

export const validSubscription = (s: unknown): s is Subscription => {
  const x = s as Subscription;
  return (
    !!x &&
    typeof x.endpoint === "string" &&
    /^https:\/\//.test(x.endpoint) &&
    x.endpoint.length < 1000 &&
    typeof x.keys?.p256dh === "string" &&
    typeof x.keys?.auth === "string"
  );
};

/** Tell every device she turned notifications on for. Never throws. */
export async function notify(n: { title: string; body: string; url: string; tag?: string }) {
  try {
    const subs = await db.umiPush.findMany();
    if (!subs.length) return;
    const k = await keys();
    const site = process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://example.com";
    webpush.setVapidDetails(site.startsWith("http") ? site : `https://${site}`, k.publicKey, k.privateKey);
    const payload = JSON.stringify({ ...n, body: n.body.slice(0, 180) });
    await Promise.all(
      subs.map(async (s) => {
        try {
          await webpush.sendNotification(
            { endpoint: s.endpoint, keys: s.keys as Subscription["keys"] },
            payload,
            {
              TTL: 60 * 60 * 12,
              urgency: "high",
            },
          );
        } catch (e) {
          const code = (e as { statusCode?: number }).statusCode;
          // that device turned them off, or the browser forgot it
          if (code === 404 || code === 410)
            await db.umiPush.delete({ where: { endpoint: s.endpoint } }).catch(() => {});
        }
      }),
    );
  } catch {
    // a notification is a nicety: never let it break a reply
  }
}
