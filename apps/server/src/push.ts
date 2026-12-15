/**
 * Turn reminders over Web Push. Turns are asynchronous, so when the table
 * starts waiting on a hero, every device that asked to be told gets a nudge,
 * even with the app closed. Keys come from the environment or are made once
 * and kept beside the campaigns.
 */
import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import webpush from "web-push";
import { z } from "zod";

export const subscriptionSchema = z.object({
  endpoint: z.url().max(2000),
  expirationTime: z.number().nullable().optional(),
  keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }),
});
export type PushSubscription = z.infer<typeof subscriptionSchema>;

export interface Subscriber {
  characterIds: string[];
  subscription: PushSubscription;
  addedAt: string;
}

export interface PushMessage {
  title: string;
  body: string;
  /** Where a tap should take the player (a path on the server's own origin). */
  url: string;
  /** One notification per table: a newer nudge replaces the older one. */
  tag: string;
}

export type PushSender = (sub: PushSubscription, msg: PushMessage) => Promise<{ gone?: boolean }>;

export interface VapidKeys {
  publicKey: string;
  privateKey: string;
  subject: string;
}

export async function loadVapid(dataDir: string): Promise<VapidKeys> {
  const subject = process.env.VAPID_SUBJECT ?? "mailto:dungeon-master@localhost";
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY)
    return {
      publicKey: process.env.VAPID_PUBLIC_KEY,
      privateKey: process.env.VAPID_PRIVATE_KEY,
      subject,
    };
  const file = join(dataDir, "vapid.json");
  if (existsSync(file)) {
    const k = JSON.parse(await readFile(file, "utf8")) as Omit<VapidKeys, "subject">;
    return { ...k, subject };
  }
  const k = webpush.generateVAPIDKeys();
  await writeFile(file, JSON.stringify(k, null, 2), { mode: 0o600 });
  return { ...k, subject };
}

export function webPushSender(keys: VapidKeys): PushSender {
  return async (sub, msg) => {
    try {
      await webpush.sendNotification(sub, JSON.stringify(msg), {
        vapidDetails: keys,
        TTL: 60 * 60 * 24,
        urgency: "normal",
        topic: msg.tag.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32),
      });
      return {};
    } catch (err) {
      const code = (err as { statusCode?: number }).statusCode;
      // 404 and 410: the browser dropped this subscription for good.
      if (code === 404 || code === 410) return { gone: true };
      throw err;
    }
  };
}

/** Subscribers for one campaign, kept in `<id>.subs.json`. */
export class SubscriberFile {
  constructor(private file: string) {}
  async load(): Promise<Subscriber[]> {
    if (!existsSync(this.file)) return [];
    try {
      return JSON.parse(await readFile(this.file, "utf8")) as Subscriber[];
    } catch {
      return [];
    }
  }
  async save(subs: Subscriber[]) {
    await writeFile(this.file, JSON.stringify(subs, null, 2));
  }
  async add(sub: Subscriber) {
    const all = (await this.load()).filter(
      (s) => s.subscription.endpoint !== sub.subscription.endpoint,
    );
    await this.save([...all, sub].slice(-50));
  }
  async remove(endpoint: string) {
    await this.save((await this.load()).filter((s) => s.subscription.endpoint !== endpoint));
  }
}
