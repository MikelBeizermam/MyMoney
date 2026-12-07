// Sends a test notification to the signed-in user's devices (button in the web app's settings).
// verify_jwt is off so the CORS preflight passes; the user's JWT is checked below.
import { createClient } from "npm:@supabase/supabase-js@2";
import { notifyUser } from "./push.ts";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data, error } = await admin.auth.getUser(jwt);
  if (error || !data.user) return json({ error: "unauthorized" }, 401);

  const sent = await notifyUser(admin, data.user.id, {
    title: "MyMoney",
    body: "ההתראות פועלות ✓ מעכשיו כל תשלום ב-Apple Pay יופיע כאן.",
    tag: "test",
  });
  return json({ sent });
});
