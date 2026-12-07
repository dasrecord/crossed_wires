"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowRight, DoorOpen, LoaderCircle, Plus, Shuffle } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { browserClient, requestGame } from "@/lib/supabase/client";
import { Header } from "./ui";

export function HomeScreen() {
  const router = useRouter();
  const [name, setName] = useState(""); const [joinName, setJoinName] = useState("");
  const [code, setCode] = useState(""); const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  const configured = Boolean(browserClient());
  async function create(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try { const room = await requestGame("/api/rooms", { body: { name } }); router.push(`/room/${room.code}`); }
    catch (error) { setError(error instanceof Error ? error.message : "Could not create a room."); setBusy(false); }
  }
  async function join(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try { const room = await requestGame(`/api/rooms/${code.toUpperCase()}`, { body: { type: "join", name: joinName } }); router.push(`/room/${room.code}`); }
    catch (error) { setError(error instanceof Error ? error.message : "Could not join this room."); setBusy(false); }
  }
  return <><Header /><main className="home">
    <div className="home-title"><div><p className="eyebrow">Game night / Kayla&apos;s table</p><h1>Crossed Wires</h1></div><div className="team-tokens"><Image src="/red-seal.svg" alt="Red team" width={46} height={46} /><span className="muted">vs</span><Image src="/blue-seal.svg" alt="Blue team" width={46} height={46} /></div></div>
    {!configured && <div className="notice">Multiplayer is not connected yet. <a href="/setup">Open setup checklist</a></div>}
    {error && <div className="notice error" role="alert">{error}</div>}
    <div className="home-forms">
      <form className="home-form" onSubmit={create}><div className="form-heading"><Plus size={25} /><h2>New table</h2></div><label className="field">Your nickname<input autoComplete="nickname" value={name} onChange={(event) => setName(event.target.value)} placeholder="Kayla" maxLength={20} required /></label><div className="settings-summary"><span className="tag">2 teams</span><span className="tag">4 seats + queue</span></div><button className="button primary full" disabled={busy || !configured}>{busy ? <LoaderCircle size={17} className="spin" /> : <Plus size={17} />}Create room</button></form>
      <form className="home-form" onSubmit={join}><div className="form-heading"><DoorOpen size={25} /><h2>Join the table</h2></div><label className="field">Your nickname<input autoComplete="nickname" value={joinName} onChange={(event) => setJoinName(event.target.value)} placeholder="Your name" maxLength={20} required /></label><label className="field">Room code<input className="code-input" value={code} onChange={(event) => setCode(event.target.value.toUpperCase().replace(/[^A-Z2-9]/g, ""))} placeholder="ABCDEF" minLength={6} maxLength={6} required autoCapitalize="characters" spellCheck={false} /></label><button className="button accent full" disabled={busy || !configured}><ArrowRight size={17} />Join room</button></form>
    </div>
    <section className="home-table"><div className="team-tokens"><Image src="/red-seal.svg" alt="" width={46} height={46} /><Image src="/blue-seal.svg" alt="" width={46} height={46} /><div><h3>Practice table</h3><p className="muted">Local / four sample players</p></div></div><Link href="/practice" className="button"><Shuffle size={17} />Open practice<ArrowRight size={15} /></Link></section>
    <footer className="home-footer"><span>Made for the people around your table.</span><Link href="/setup">Setup checklist<ArrowRight size={12} style={{ display: "inline", marginLeft: 6 }} /></Link></footer>
  </main></>;
}