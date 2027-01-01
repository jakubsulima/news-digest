import "server-only";
import webPush from "web-push";
import { z } from "zod";
import { isAllowedReaderEmail } from "./env";
import { createSupabaseAdminClient } from "./supabase";

export const pushEndpoint = z.string().max(1800).refine(value => {
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  return value === url.href && url.protocol === "https:" && !url.port && !url.username && !url.password &&
    !url.hash && url.pathname.length > 1 &&
    (/^([a-z0-9-]+\.)+push\.apple\.com$/.test(url.hostname) ||
      url.hostname === "fcm.googleapis.com" || url.hostname === "updates.push.services.mozilla.com");
});

export const pushKeys = z.object({
  auth: z.string().regex(/^[A-Za-z0-9_-]{22}$/),
  p256dh: z.string().regex(/^[A-Za-z0-9_-]{87}$/),
});

export function pushConfig() {
  const { VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey, VAPID_SUBJECT: subject } = process.env;
  return publicKey && privateKey && subject ? { publicKey, privateKey, subject } : null;
}

export async function deliverEditionAlerts() {
  const vapidDetails = pushConfig();
  if (!vapidDetails) return;
  const db = createSupabaseAdminClient();
  const { data, error } = await db.rpc("claim_edition_alerts", {});
  if (error) throw Error("Cannot claim edition alerts");
  await Promise.all((data ?? []).map(async row => {
    const keys = pushKeys.safeParse(row.keys);
    let expired = !keys.success || !pushEndpoint.safeParse(row.endpoint).success || !isAllowedReaderEmail(row.email);
    if (!expired && keys.success) {
      try {
        await webPush.sendNotification({ endpoint: row.endpoint, keys: keys.data },
          JSON.stringify({ edition: row.run_id, locale: row.locale }),
          { vapidDetails, TTL: 21_600, timeout: 8000, topic: row.run_id.replaceAll("-", "") });
      } catch (error) {
        const status = (error as { statusCode?: number }).statusCode;
        expired = status === 410 || status === 404;
        if (!expired) {
          console.warn("Edition push failed", { status, attempt: row.attempt });
          return;
        }
      }
    }
    const result = await db.rpc("finish_edition_alert", {
      p_device: row.device_id, p_run: row.run_id, p_expired: expired,
    });
    if (result.error) console.warn("Cannot confirm edition delivery");
  }));
}
