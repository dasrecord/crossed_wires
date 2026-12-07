import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const clients = new Map<string, SupabaseClient>();
export function browserClient(display = false) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;
  const storageKey = display ? "crossed-wires-display" : "crossed-wires-player";
  if (!clients.has(storageKey)) clients.set(storageKey, createClient(url, key, { auth: { storageKey, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } }));
  return clients.get(storageKey)!;
}

let sessions: Record<string, Promise<string> | undefined> = {};
export async function guestToken(display = false) {
  const client = browserClient(display);
  if (!client) throw new Error("Supabase is not connected yet. See the setup guide.");
  const storageKey = display ? "display" : "player";
  if (!sessions[storageKey]) sessions[storageKey] = (async () => {
    const { data, error } = await client.auth.getSession();
    if (error) throw new Error(error.message);
    if (data.session) return data.session.access_token;
    const result = await client.auth.signInAnonymously();
    if (result.error || !result.data.session) throw new Error(result.error?.message ?? "Could not join as a guest.");
    return result.data.session.access_token;
  })();
  try { return await sessions[storageKey]!; }
  finally { sessions = { ...sessions, [storageKey]: undefined }; }
}

export async function requestGame(path: string, options?: { body?: unknown; display?: boolean }) {
  const token = await guestToken(options?.display);
  const response = await fetch(path, {
    method: options?.body ? "POST" : "GET", cache: "no-store",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    ...(options?.body ? { body: JSON.stringify(options.body) } : {}),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? "Could not update this game.");
  return result;
}