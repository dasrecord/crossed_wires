"use client";

import { ArrowRight, LoaderCircle, Tv } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useRoom } from "@/hooks/use-room";
import { GameSurface } from "./game-surface";
import { Header } from "./ui";

export function RoomScreen({ code, display = false }: { code: string; display?: boolean }) {
  const room = useRoom(code, display); const [name, setName] = useState(display ? "Shared display" : "");
  async function join(event: FormEvent) { event.preventDefault(); await room.join(name); }
  if (room.view) return <GameSurface view={room.view} busy={room.busy} error={room.error} send={room.send} connected={room.connected} display={display} />;
  return <><Header /><main className="room-shell">{room.loading ? <div className="loading"><LoaderCircle className="spin" size={20} />Opening table...</div> : <section className="join-panel"><p className="eyebrow">Room {code}</p><h1>{display ? "Shared display" : "Join the table."}</h1>{room.error && <div className="notice error" role="alert">{room.error}</div>}<form onSubmit={join}><label className="field">{display ? "Display name" : "Your nickname"}<input value={name} onChange={(event) => setName(event.target.value)} maxLength={20} required autoComplete="nickname" /></label><button className="button primary full" disabled={room.busy}>{display ? <Tv size={18} /> : <ArrowRight size={18} />}{display ? "Open board" : "Join room"}</button></form></section>}</main></>;
}