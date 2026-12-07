// Web push to every device where the user turned MyMoney notifications on.
// VAPID keys come from Supabase Vault through get_vapid_keys() (service role only).
import webpush from "npm:web-push@3.6.7";
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";

export interface PushMessage {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

let configured = false;

/** Sends the message to all of the user's devices; returns how many accepted it. */
export async function notifyUser(admin: SupabaseClient, userId: string, message: PushMessage): Promise<number> {
  const { data: subs } = await admin.from("push_subscriptions").select("id, endpoint, p256dh, auth").eq("user_id", userId);
  if (!subs || subs.length === 0) return 0;

  if (!configured) {
    const { data: keys, error } = await admin.rpc("get_vapid_keys").single<{ public_key: string; private_key: string }>();
    if (error || !keys?.public_key || !keys?.private_key) {
      console.error("VAPID keys missing", error?.message);
      return 0;
    }
    webpush.setVapidDetails("https://mikelbeizermam.github.io/MyMoney/", keys.public_key, keys.private_key);
    configured = true;
  }

  const payload = JSON.stringify({ url: "/MyMoney/", ...message });
  let sent = 0;
  await Promise.all(
    subs.map(async (s: { id: string; endpoint: string; p256dh: string; auth: string }) => {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          payload,
          { TTL: 3600, urgency: "high" },
        );
        sent++;
        await admin.from("push_subscriptions").update({ last_used_at: new Date().toISOString() }).eq("id", s.id);
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        // 404/410: the device unsubscribed or the app was removed – forget it.
        if (status === 404 || status === 410) await admin.from("push_subscriptions").delete().eq("id", s.id);
        else console.error("push failed", status, (err as Error).message);
      }
    }),
  );
  return sent;
}
