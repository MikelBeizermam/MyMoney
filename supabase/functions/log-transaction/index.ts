// Receives Apple Pay payments from the iOS Shortcuts "Wallet" automation and stores them
// as transactions, so the web app (saved to the home screen) needs no native app.
//
//   POST /functions/v1/log-transaction?token=<personal token>
//   Body (JSON or form): { "amount": "₪45.90", "merchant": "שופרסל", "card": "ישראכרט" }
//
// The token is created in the web app's settings (create_shortcut_token) and only its
// SHA-256 hash is stored. Each saved payment also triggers a MyMoney push notification
// (if the user turned them on); the plain-text reply is for the shortcut itself.
// Deployed with verify_jwt = false: the personal token is the authentication.
import { createClient } from "npm:@supabase/supabase-js@2";
import { CLASSIFIER_RULES } from "./classifierRules.ts";
import { notifyUser } from "./push.ts";

const CATEGORY_LABELS: Record<string, string> = {
  supermarket: "סופרמרקט",
  restaurants: "מסעדות",
  fuel: "דלק ותחבורה",
  health: "בריאות",
  shopping: "קניות",
  entertainment: "בידור",
  education: "חינוך",
  housing: "דיור",
  coffee: "קפה",
  other: "בית עסק לא מוכר",
};

/** Same payment (amount + merchant) within this window is recorded once. */
const DUPLICATE_WINDOW_MS = 3 * 60 * 1000;

const admin = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false } },
);

Deno.serve(async (req) => {
  if (req.method !== "POST") return reply(405, "יש לשלוח את הבקשה בשיטת POST.");

  const body = await readBody(req);
  const url = new URL(req.url);
  const token = (url.searchParams.get("token") ?? req.headers.get("x-shortcut-token") ?? text(body.token)).trim();
  if (!token) return reply(401, "חסר הקוד האישי בקישור. צור קישור חדש בהגדרות של MyMoney.");

  const { data: owner, error: ownerError } = await admin
    .from("shortcut_tokens")
    .select("user_id")
    .eq("token_hash", await sha256(token))
    .maybeSingle();
  if (ownerError) return reply(500, "שגיאה בשרת. נסה שוב.");
  if (!owner) return reply(401, "הקישור לא תקין או שנותק. צור קישור חדש בהגדרות של MyMoney.");
  const userId: string = owner.user_id;

  const amount = parseAmount(text(body.amount));
  const merchant = text(body.merchant).trim() || "עסקה";
  const walletCard = text(body.card).trim();
  const { data: cardRows } = await admin
    .from("cards")
    .select("id, name, wallet_name, color, position")
    .eq("user_id", userId)
    .order("position");
  const { name: cardName, unresolved } = await resolveCard(userId, walletCard, (cardRows ?? []) as CardRow[]);

  if (amount !== null) {
    const since = new Date(Date.now() - DUPLICATE_WINDOW_MS).toISOString();
    const { data: dup } = await admin
      .from("transactions")
      .select("id")
      .eq("user_id", userId)
      .eq("merchant", merchant)
      .eq("amount", amount)
      .is("deleted_at", null)
      .gte("date", since)
      .limit(1);
    if (dup && dup.length > 0) return reply(200, `העסקה כבר נרשמה\n${describe(amount, merchant)}`);
  }

  // Never drop a payment: an empty amount is saved as 0 with a note asking for a fix.
  const notes: string[] = [];
  if (amount === null) notes.push("הסכום לא התקבל מ-Wallet. צריך לעדכן אותו ידנית.");
  if (unresolved) notes.push(`כרטיס ב-Wallet: ${walletCard}`);

  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  const { error: insertError } = await admin.from("transactions").insert({
    id,
    user_id: userId,
    amount: amount ?? 0,
    merchant,
    date: now,
    category: classify(merchant),
    card: cardName,
    notes: notes.join("\n"),
    updated_at: now,
  });
  if (insertError) return reply(500, "שמירת העסקה נכשלה. נסה שוב.");

  await admin.from("shortcut_tokens").update({ last_used_at: now }).eq("user_id", userId);

  // Separate lines keep Hebrew and English from mixing up in the notification.
  const details = `${describe(amount, merchant)} · ${cardName}`;
  await withTimeout(
    notifyUser(admin, userId, { title: amount === null ? "MyMoney · צריך לעדכן סכום" : "MyMoney", body: details, tag: id }),
    6000,
  ).catch((err) => console.error("notify failed", (err as Error).message));
  return reply(200, `נרשם ✓\n${details}`);
});

// MARK: - Helpers

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([promise, new Promise<T>((_, reject) => setTimeout(() => reject(new Error("timeout")), ms))]);
}

function reply(status: number, message: string): Response {
  return new Response(message, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });
}

/** Shortcuts sends JSON or form data depending on how the action is set up. */
async function readBody(req: Request): Promise<Record<string, unknown>> {
  const raw = await req.text();
  if (!raw.trim()) return {};
  try {
    const json = JSON.parse(raw);
    if (json && typeof json === "object") return json as Record<string, unknown>;
  } catch {
    // not JSON – fall through to form data
  }
  return Object.fromEntries(new URLSearchParams(raw));
}

function text(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value);
}

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** "45.9", "₪45.90", "45,90 ₪", "1,234.50", "1.234,50" → number. Same rules as the iOS app. */
export function parseAmount(input: string): number | null {
  let s = input.replace(/[^0-9.,]/g, "");
  if (!/[0-9]/.test(s)) return null;
  const dot = s.lastIndexOf(".");
  const comma = s.lastIndexOf(",");
  if (dot >= 0 && comma >= 0) {
    s = dot > comma ? s.replace(/,/g, "") : s.replace(/\./g, "").replace(",", ".");
  } else if (comma >= 0) {
    const decimals = s.length - comma - 1;
    const single = s.indexOf(",") === comma;
    s = single && decimals >= 1 && decimals <= 2 ? s.replace(",", ".") : s.replace(/,/g, "");
  } else if (dot >= 0 && s.indexOf(".") !== dot) {
    s = s.replace(/\./g, "");
  }
  const value = Number(s);
  if (!Number.isFinite(value) || value <= 0) return null;
  return Math.round(value * 100) / 100;
}

interface CardRow {
  id: string;
  name: string;
  wallet_name: string | null;
  color: string;
  position: number;
}

/** Same palette as the web app (CARD_PALETTE in web/src/lib/types.ts). */
const CARD_PALETTE = ["#FF6B6B", "#60A5FA", "#F59E0B", "#A78BFA", "#34D399", "#F472B6", "#22D3EE", "#FB923C", "#84CC16", "#E879F9"];

/**
 * Picks the user's card for a payment. A card the user already has is matched (and learns its
 * Wallet name the first time, so renaming it later doesn't break matching). A card Wallet reports
 * that the user doesn't have yet is added to their cards automatically.
 */
async function resolveCard(userId: string, walletCard: string, cards: CardRow[]): Promise<{ name: string; unresolved: boolean }> {
  const fallback = cards[0]?.name ?? "ישראכארט";
  const matched = matchCard(walletCard, cards);
  if (matched) {
    if (walletCard && !matched.wallet_name) {
      await admin.from("cards").update({ wallet_name: walletCard }).eq("id", matched.id);
    }
    return { name: matched.name, unresolved: false };
  }
  if (!walletCard) return { name: fallback, unresolved: false };

  const name = walletCard.slice(0, 40).trim();
  const color = CARD_PALETTE.find((c) => !cards.some((card) => card.color === c)) ?? CARD_PALETTE[cards.length % CARD_PALETTE.length];
  const position = cards.reduce((max, c) => Math.max(max, c.position), -1) + 1;
  const { error } = await admin
    .from("cards")
    .upsert({ user_id: userId, name, wallet_name: walletCard, color, position }, { onConflict: "user_id,name", ignoreDuplicates: true });
  if (error) {
    console.error("auto-add card failed", error.message);
    return { name: fallback, unresolved: true };
  }
  return { name, unresolved: false };
}

/**
 * Finds the user's card for a Wallet card name, ignoring case, spaces and separators:
 * 1. a card that already learned this exact Wallet name;
 * 2. a card with exactly this name;
 * 3. a card that hasn't learned its Wallet name yet, where either name contains the other
 *    (longest wins, so "ישראכארט עסקי" beats "ישראכארט"); or the default cards' keywords.
 * Cards that already know their Wallet name only match it exactly, so a friend's
 * "One Zero Business" doesn't land on your "One Zero".
 */
function matchCard(walletName: string, cards: CardRow[]): CardRow | null {
  const n = normalizeName(walletName);
  if (!n) return null;
  const byWallet = cards.find((c) => c.wallet_name && normalizeName(c.wallet_name) === n);
  if (byWallet) return byWallet;
  const exact = cards.find((c) => normalizeName(c.name) === n);
  if (exact) return exact;

  const unlearned = cards.filter((c) => !c.wallet_name);
  const partial = unlearned
    .filter((c) => {
      const k = normalizeName(c.name);
      return k && (n.includes(k) || k.includes(n));
    })
    .sort((a, b) => normalizeName(b.name).length - normalizeName(a.name).length);
  if (partial.length > 0) return partial[0];

  let legacy: string | null = null;
  if (n.includes("כאל") || /\bcal\b/.test(walletName.toLowerCase())) legacy = "כאל";
  else if (["ישראכרט", "ישראכארט", "isracard", "אמריקןאקספרס", "americanexpress", "amex"].some((k) => n.includes(k))) legacy = "ישראכארט";
  return (legacy && unlearned.find((c) => c.name === legacy)) || null;
}

/** Case, spaces and separators don't matter: "Fly Card" = "FlyCard" = "fly-card". */
function normalizeName(name: string): string {
  return name.toLowerCase().replace(/[\s\-_.·•]+/g, "");
}

function classify(merchant: string): string {
  const lower = merchant.toLowerCase();
  for (const [category, keywords] of CLASSIFIER_RULES) {
    if (keywords.some((k) => lower.includes(k.toLowerCase()))) return CATEGORY_LABELS[category];
  }
  return CATEGORY_LABELS.other;
}

function describe(amount: number | null, merchant: string): string {
  const sum = amount === null ? "סכום חסר" : `₪${amount.toFixed(2)}`;
  return `${sum} · ${merchant}`;
}
