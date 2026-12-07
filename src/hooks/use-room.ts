"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { browserClient, guestToken, requestGame } from "@/lib/supabase/client";
import type { Action, View } from "@/lib/game/types";

export function useRoom(code: string, display: boolean) {
  const [view, setView] = useState<View | null>(null);
  const [error, setError] = useState(""); const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false); const [connected, setConnected] = useState(false);
  const latest = useRef<View | null>(null); const sending = useRef(false);
  function accept(next: View) {
    if (!latest.current || next.version >= latest.current.version) { latest.current = next; setView(next); }
  }
  const refresh = useEffectEvent(async () => {
    try { accept(await requestGame(`/api/rooms/${code}${display ? "?display=1" : ""}`, { display })); setError(""); setConnected(true); }
    catch (error) { if (latest.current) setError(error instanceof Error ? error.message : "Reconnecting..."); setConnected(false); }
    finally { setLoading(false); }
  });
  useEffect(() => { const initial = setTimeout(() => void refresh(), 0); return () => clearTimeout(initial); }, [code, display]);
  const member = view?.you;
  useEffect(() => {
    if (!member) return;
    const client = browserClient(display);
    if (!client) return;
    let disposed = false; let inFlight = false;
    async function update() { if (disposed || inFlight) return; inFlight = true; try { await refresh(); } finally { inFlight = false; } }
    const channel = client.channel(`table-${code}-${display ? "display" : "player"}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "room_updates", filter: `code=eq.${code}` }, () => void update());
    void guestToken(display).then((token) => { if (!disposed) { void client.realtime.setAuth(token); channel.subscribe(); } }).catch(() => {});
    const interval = setInterval(() => void update(), 2500);
    const focus = () => { if (!document.hidden) void update(); };
    window.addEventListener("focus", focus); document.addEventListener("visibilitychange", focus);
    return () => { disposed = true; clearInterval(interval); window.removeEventListener("focus", focus); document.removeEventListener("visibilitychange", focus); void client.removeChannel(channel); };
  }, [code, display, member]);

  async function join(name: string) {
    setBusy(true); setError("");
    try { accept(await requestGame(`/api/rooms/${code}`, { display, body: { type: "join", name, display } })); return true; }
    catch (error) { setError(error instanceof Error ? error.message : "Could not join."); return false; }
    finally { setBusy(false); }
  }
  async function send(action: Action) {
    if (!latest.current || sending.current || display) return false;
    sending.current = true; setBusy(true); setError("");
    try { accept(await requestGame(`/api/rooms/${code}`, { body: { action, version: latest.current.version, actionId: crypto.randomUUID() } })); return true; }
    catch (error) {
      const message = error instanceof Error ? error.message : "Could not make that move.";
      try { accept(await requestGame(`/api/rooms/${code}`)); } catch {}
      setError(message); return false;
    } finally { sending.current = false; setBusy(false); }
  }
  return { view, error, loading, busy, connected, join, send };
}