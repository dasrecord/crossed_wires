"use client";

import Image from "next/image";
import { ArrowRight, Check, Circle, Copy, Crown, Diamond, Eye, Flag, KeyRound, LoaderCircle, Pause, Play, QrCode, RefreshCw, Send as SendIcon, Settings2, Skull, Sparkles, Timer, Tv, Users, Volume2, VolumeX } from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import type { Color, Player, Team, View } from "@/lib/game/types";
import { Header, Modal } from "./ui";
import { packNames, ruleNames, SettingsDialog, type Send } from "./settings-dialog";

function Symbol({ color }: { color: Color }) {
  if (color === "red") return <Sparkles size={15} />;
  if (color === "blue") return <Diamond size={15} />;
  if (color === "assassin") return <Skull size={15} />;
  return <Circle size={13} />;
}
const capital = (text: string) => text[0].toUpperCase() + text.slice(1);
const countLabel = (count: number) => count === -1 ? "Unlimited" : String(count);
function roleName(person: Player) {
  return person.role === "spymaster" ? "Spymaster" : person.role === "guesser" ? (person.captain ? "Guess captain" : "Guesser") : person.role === "display" ? "Shared display" : "Next-game queue";
}

function Person({ person, view, controls }: { person: Player; view: View; controls?: ReactNode }) {
  return <div className="person"><span className={`avatar ${person.team ?? ""}`}>{person.name.slice(0, 2).toUpperCase()}</span><div className="person-main"><div className="person-name">{person.name}{person.id === view.you && <span className="muted">(you)</span>}{person.id === view.hostId && <Crown size={12} aria-label="Host" />}</div><div className="person-role">{roleName(person)}</div></div>{controls ?? <span className="person-status">{view.serverNow - person.lastSeen > 30_000 ? "Away" : person.ready && !view.match ? "Ready" : ""}</span>}</div>;
}

function ShareDialog({ code, close }: { code: string; close: () => void }) {
  const [qr, setQr] = useState(""); const [copied, setCopied] = useState(false); const [error, setError] = useState("");
  const url = `${window.location.origin}/room/${code}`;
  useEffect(() => { let live = true; void QRCode.toDataURL(url, { width: 280, margin: 2, color: { dark: "#242923", light: "#ffffff" } }).then((data) => { if (live) setQr(data); }).catch(() => { if (live) setError("Could not generate the QR code."); }); return () => { live = false; }; }, [url]);
  async function copy() { try { await navigator.clipboard.writeText(url); setCopied(true); } catch { setError("Clipboard unavailable. Select the room link below."); } }
  return <Modal title="Invite to the table" close={close}>{qr && <Image src={qr} alt={`QR code to join room ${code}`} width={220} height={220} className="qr" unoptimized />}<p className="share-code">{code}</p><div className="share-url"><input aria-label="Room link" readOnly value={url} onFocus={(event) => event.target.select()} /><button className="icon-button" title="Copy room link" aria-label="Copy room link" onClick={() => void copy()}>{copied ? <Check size={17} /> : <Copy size={17} />}</button></div>{error && <p className="notice error">{error}</p>}</Modal>;
}

function useClock(view: View) {
  const [now, setNow] = useState(view.serverNow); const offset = useRef(0);
  useEffect(() => { offset.current = view.serverNow - Date.now(); }, [view.serverNow]);
  useEffect(() => { const interval = setInterval(() => setNow(Date.now() + offset.current), 250); return () => clearInterval(interval); }, []);
  const deadline = view.match?.deadline;
  return deadline == null ? null : Math.max(0, Math.ceil((deadline - now) / 1000));
}

function WordBoard({ view, canGuess, busy, seconds, send, display }: { view: View; canGuess: boolean; busy: boolean; seconds: number | null; send: Send; display: boolean }) {
  const match = view.match!;
  const [selected, setSelected] = useState<number | null>(null);
  const hold = useRef<ReturnType<typeof setTimeout> | null>(null);
  const origin = useRef<{ x: number; y: number } | null>(null);
  const held = useRef(false); const sending = useRef(false);
  const available = canGuess && !busy && seconds !== 0;
  function cancelHold() { if (hold.current !== null) clearTimeout(hold.current); hold.current = null; origin.current = null; }
  useEffect(() => cancelHold, [available]);
  async function reveal(index: number) {
    if (!available || sending.current || match.cards[index]?.revealed) return;
    sending.current = true; cancelHold();
    try { if (await send({ type: "guess", index })) setSelected(null); } finally { sending.current = false; }
  }
  const player = view.players.find((person) => person.id === view.you)!;
  return <>
    <div className="word-board" role="group" aria-label="Word board">{match.cards.map((card, index) => <button key={`${view.round}:${index}`} type="button" className={`word-card ${selected === index && available && !card.revealed ? "selected" : ""} ${card.color ? `${card.revealed ? "revealed" : "key"}-${card.color}` : ""}`} data-index={index} disabled={!available || card.revealed} aria-label={`${card.word}${card.color ? `, ${card.color}${card.revealed ? ", revealed" : ""}` : ""}`} aria-pressed={selected === index && available && !card.revealed} onClick={(event) => { if (held.current && event.detail !== 0) { held.current = false; return; } held.current = false; setSelected(index); }} onDoubleClick={() => { if (selected === index) void reveal(index); }} onPointerDown={(event) => { held.current = false; if (event.pointerType === "mouse" || selected !== index) return; origin.current = { x: event.clientX, y: event.clientY }; hold.current = setTimeout(() => { held.current = true; void reveal(index); }, 650); }} onPointerMove={(event) => { if (origin.current && Math.hypot(event.clientX - origin.current.x, event.clientY - origin.current.y) > 10) cancelHold(); }} onPointerUp={cancelHold} onPointerCancel={cancelHold} onPointerLeave={cancelHold} onContextMenu={(event) => { if (selected === index) event.preventDefault(); }}><span className="card-corner" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span><span className="word">{card.word}</span>{card.color && <span className="card-symbol" aria-hidden="true"><Symbol color={card.color} /></span>}</button>)}</div>
    <div className="board-footer"><span>{selected !== null && available && !match.cards[selected]?.revealed ? <button className="button reveal-selection" type="button" onClick={() => void reveal(selected)}><Eye size={15} />Reveal {match.cards[selected].word}</button> : view.keyVisible && !display ? <><KeyRound size={13} style={{ display: "inline", marginRight: 5 }} />Private spymaster key</> : display ? "Shared display" : `${player.name} / ${roleName(player)}`}</span><span>Round {view.round} / turn {match.turn}</span></div>
  </>;
}

export function GameSurface({ view, busy, error, send, connected = true, display = false, practiceControls, editPracticeSettings }: { view: View; busy: boolean; error: string; send: Send; connected?: boolean; display?: boolean; practiceControls?: ReactNode; editPracticeSettings?: () => void }) {
  const [settingsOpen, setSettingsOpen] = useState(false); const [shareOpen, setShareOpen] = useState(false);
  const [word, setWord] = useState(""); const [count, setCount] = useState(2);
  const [sound, setSound] = useState(false); const audio = useRef<AudioContext | null>(null); const lastBeep = useRef("");
  const seconds = useClock(view); const match = view.match;
  const player = view.players.find((person) => person.id === view.you)!;
  const host = view.hostId === view.you && !display;
  const waiting = view.players.filter((person) => person.role === "queued").sort((first, second) => first.joinedAt - second.joinedAt);
  const mine = !display && player.team === match?.team;
  const canClue = mine && player.role === "spymaster" && match?.phase === "clue" && !match.paused;
  const canGuess = mine && player.captain && match?.phase === "guess" && !match.paused;
  const currentClue = match?.clues.at(-1);
  const turnPlayer = view.players.find((person) => person.team === match?.team && (match?.phase === "clue" ? person.role === "spymaster" : person.role === "guesser" && person.captain));
  const maxCount = match ? (match.starter === match.team ? 9 : 8) - match.cards.filter((card) => card.color === match.team && card.revealed).length : 9;
  const selectedCount = view.settings.rule === "stakes" ? Math.max(1, Math.min(count, maxCount)) : count;
  useEffect(() => {
    if (!sound || seconds === null || seconds < 1 || seconds > 10 || !match?.deadline) return;
    const key = `${match.deadline}:${seconds}`;
    if (lastBeep.current === key || !audio.current) return;
    lastBeep.current = key;
    const oscillator = audio.current.createOscillator(); const gain = audio.current.createGain();
    oscillator.connect(gain); gain.connect(audio.current.destination); oscillator.frequency.value = seconds <= 3 ? 880 : 660;
    gain.gain.value = .06; oscillator.start(); oscillator.stop(audio.current.currentTime + .08);
  }, [sound, seconds, match?.deadline]);
  useEffect(() => () => { void audio.current?.close(); }, []);
  async function toggleSound() { try { if (!audio.current) audio.current = new AudioContext(); await audio.current.resume(); setSound((current) => !current); } catch { setSound(false); } }
  async function giveClue(event: FormEvent) { event.preventDefault(); if (await send({ type: "clue", word, count: selectedCount })) setWord(""); }
  function seatControl(person: Player) {
    return <select className="seat-select" aria-label={`Seat for ${person.name}`} value={`${person.team ?? "queued"}:${person.role}`} disabled={busy} onChange={(event) => { const [team, role] = event.target.value.split(":"); void send({ type: "seat", playerId: person.id, team: team as Team, role: role as "spymaster" | "guesser" }); }}><option value="queued:queued" disabled>Queue</option><option value="red:guesser">Red guesser</option><option value="blue:guesser">Blue guesser</option><option value="red:spymaster">Red spymaster</option><option value="blue:spymaster">Blue spymaster</option></select>;
  }
  const onlineSeats = view.players.filter((person) => person.role === "guesser" || person.role === "spymaster");
  const readyToStart = ["red", "blue"].every((team) => onlineSeats.some((person) => person.team === team && person.role === "spymaster") && onlineSeats.some((person) => person.team === team && person.role === "guesser")) && onlineSeats.every((person) => person.ready);

  return <div className={display ? "display" : ""}><Header><span className="live-dot" style={connected ? undefined : { background: "#bb8731" }} /><span>{practiceControls ? "Local practice" : connected ? "Connected" : "Reconnecting"}</span></Header><main className="room-shell">
    {practiceControls && <div className="practice-strip"><span className="tag dark">LOCAL PRACTICE</span>{practiceControls}</div>}
    <div className="room-toolbar"><div className="room-label"><h1>{practiceControls ? "Practice table" : `Room ${view.code}`}</h1><span className="tag">{ruleNames[view.settings.rule]}</span><span className="tag hide-mobile">{packNames[view.settings.pack]}</span></div><div className="toolbar">{!practiceControls && <><button className="icon-button" title="Invite / QR code" aria-label="Invite players" onClick={() => setShareOpen(true)}><QrCode size={18} /></button><a className="icon-button" title="Open shared display" aria-label="Open shared display" href={`/room/${view.code}/display`} target="_blank" rel="noopener noreferrer"><Tv size={18} /></a></>}<button className="icon-button" title="Settings" aria-label="Settings" onClick={() => setSettingsOpen(true)}><Settings2 size={18} /></button><button className="icon-button" title={sound ? "Mute timer" : "Enable timer sound"} aria-label={sound ? "Mute timer" : "Enable timer sound"} aria-pressed={sound} onClick={() => void toggleSound()}>{sound ? <Volume2 size={18} /> : <VolumeX size={18} />}</button></div></div>
    {error && <div className="notice error" role="alert">{error}</div>}
    {match?.paused && <div className="notice"><div className="toolbar"><Pause size={16} /><strong>Game paused</strong>{host && <><button className="button" disabled={busy} onClick={() => void send({ type: "resume" })}><Play size={15} />Resume</button><button className="button danger" disabled={busy} onClick={() => { if (window.confirm("End this round without scoring and return to the lobby?")) void send({ type: "lobby", rotate: false }); }}>End round</button></>}</div></div>}
    {match?.phase === "finished" && <div className="result" role="status"><h2>{capital(match.winner!)} wins!</h2><p>{match.reason}</p>{host && <div className="toolbar" style={{ marginTop: 14 }}><button className="button primary" disabled={busy} onClick={() => void send({ type: "lobby", rotate: false })}><RefreshCw size={16} />Rematch</button><button className="button" disabled={busy} onClick={() => void send({ type: "lobby", rotate: true })}><Users size={16} />Rotate players</button></div>}</div>}
    <div className="scoreboard">{(["red", "blue"] as const).map((team) => <section className={`team-score ${team} ${match?.team === team && match.phase !== "finished" ? "current" : ""}`} key={team} aria-label={`${team} team`}><div className="score-identity"><Image src={`/${team}-seal.svg`} alt="" width={43} height={43} /><div><h2>{capital(team)} team</h2><p className="score-caption">{view.wins[team]} {view.wins[team] === 1 ? "win" : "wins"}</p></div></div><div className="score-count"><div className="score-number">{match ? (match.starter === team ? 9 : 8) - match.cards.filter((card) => card.revealed && card.color === team).length : view.players.filter((person) => person.team === team).length}</div><p className="score-caption">{match ? "remaining" : "players"}</p></div></section>)}</div>
    {!match ? <>
      <div className="lobby-heading"><h2>The table is open.</h2><span className="tag"><Users size={13} />{onlineSeats.length} seated</span></div>
      <div className="team-lobbies">{(["red", "blue"] as const).map((team) => <section className="team-lobby" key={team}><div className="section-heading"><h3 style={{ color: team === "red" ? "var(--red)" : "var(--blue)" }}>{capital(team)} team</h3>{team === "red" ? <Sparkles size={18} /> : <Diamond size={18} />}</div>{view.players.filter((person) => person.team === team).map((person) => <Person key={person.id} person={person} view={view} controls={host ? seatControl(person) : undefined} />)}{(["spymaster", "guesser"] as const).filter((role) => !view.players.some((person) => person.team === team && person.role === role)).map((role) => <div className="empty-seat" key={role}>{role === "spymaster" ? <KeyRound size={18} /> : <Eye size={18} />}Open {role} seat</div>)}</section>)}</div>
      <div className="lobby-actions"><div className="toolbar">{!display && <button className={`button ${player.ready ? "accent" : "primary"}`} disabled={busy} onClick={() => void send({ type: "ready", ready: !player.ready })}><Check size={16} />{player.ready ? "Ready" : player.role === "queued" ? "Ready for next game" : "I'm ready"}</button>}{host && <button className="button primary" disabled={busy || !readyToStart} onClick={() => void send({ type: "start" })}>{busy ? <LoaderCircle size={16} className="spin" /> : <Play size={16} />}Start game</button>}</div><div className="settings-summary"><span className="tag">{view.settings.overflow === "queue" ? "4 seats + queue" : "Expanded teams"}</span><span className="tag">{view.settings.timer === "off" ? "Untimed" : view.settings.timer === "bank" ? "Team banks" : "Timed"}</span></div></div>
    </> : <div className="game-layout"><section>
      <div className="board-top"><div className={`turn-title ${match.team}`}>{match.phase === "finished" ? <><Flag size={17} />Final board</> : <>{match.phase === "clue" ? <KeyRound size={17} /> : <Eye size={17} />}{capital(match.team)} / {match.phase === "clue" ? "clue" : "guess"}</>}</div><div className="toolbar">{seconds !== null && <span className={`clock ${seconds <= 10 ? "urgent" : ""}`} aria-label="Time remaining"><Timer size={17} />{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}</span>}{host && match.phase !== "finished" && <button className="icon-button" aria-label={match.paused ? "Resume game" : "Pause game"} title={match.paused ? "Resume" : "Pause"} disabled={busy} onClick={() => void send({ type: match.paused ? "resume" : "pause" })}>{match.paused ? <Play size={16} /> : <Pause size={16} />}</button>}</div></div>
      {currentClue && match.phase === "guess" && <div className="board-clue"><strong>{currentClue.word} / {countLabel(currentClue.count)}</strong><span className="muted">{match.guessesLeft} guesses left</span></div>}
      <WordBoard key={`${view.you}:${view.round}:${match.turn}:${match.phase}:${canGuess}`} view={view} canGuess={Boolean(canGuess)} busy={busy} seconds={seconds} send={send} display={display} />
    </section><aside className="sidebar">
      <section className="sidebar-section"><div className="section-heading"><h2>Current clue</h2><span className={`tag ${match.team}`}>{capital(match.team)}</span></div>{currentClue && (match.phase === "guess" || match.phase === "finished") ? <div className="clue-live"><p className="clue-word">{currentClue.word} <span className="clue-count">/ {countLabel(currentClue.count)}</span></p><p className="muted">{match.phase === "guess" ? `${match.guessesLeft} guesses left` : "Round complete"}</p>{match.phase === "guess" && turnPlayer && <p className="muted">Waiting for {turnPlayer.name}</p>}</div> : <div className="clue-live"><p className="muted">{turnPlayer ? `Waiting for ${turnPlayer.name}` : "Waiting for a player"}</p></div>}
      {canClue && <form className="clue-form" onSubmit={giveClue}><div className="clue-inputs"><input aria-label="Clue word" placeholder="CLUE" maxLength={30} value={word} onChange={(event) => setWord(event.target.value)} required disabled={busy} spellCheck={false} /><select aria-label="Clue count" value={selectedCount} onChange={(event) => setCount(Number(event.target.value))} disabled={busy}>{view.settings.rule !== "stakes" && <><option value={0}>0</option><option value={-1}>Unlimited</option></>}{Array.from({ length: view.settings.rule === "stakes" ? maxCount : 9 }, (_, index) => <option key={index + 1} value={index + 1}>{index + 1}</option>)}</select></div><button className="button primary full" disabled={busy || seconds === 0}><SendIcon size={16} />Give clue</button></form>}
      {canGuess && view.settings.rule !== "stakes" && <button className="button full" disabled={busy || !currentClue?.guesses.length} onClick={() => void send({ type: "end" })}><ArrowRight size={16} />End guessing</button>}
      </section>
      <section className="sidebar-section"><div className="section-heading"><h2>At the table</h2><Users size={16} /></div><div className="roster">{view.players.filter((person) => person.team).map((person) => <Person key={person.id} person={person} view={view} />)}</div></section>
      <section className="sidebar-section"><div className="section-heading"><h2>Clue trail</h2><span className="muted">{match.clues.length}</span></div><div className="history">{match.clues.length === 0 && <p className="muted">No clues yet</p>}{[...match.clues].reverse().map((clue, index) => <div className="history-entry" key={`${clue.word}:${index}`}><div className="history-head"><strong>{clue.word} / {countLabel(clue.count)}</strong><span className={`tag ${clue.team}`}>{capital(clue.team)}</span></div><div className="guess-list">{clue.guesses.map((guess) => <span className={`guess-chip ${guess.color}`} key={guess.word}>{guess.word}</span>)}</div></div>)}</div></section>
    </aside></div>}
    {waiting.length > 0 && <section className="queue"><div className="section-heading"><h2>Next at the table <span className="muted">/ {waiting.length}</span></h2>{player.role === "queued" && !display && match && <button className="button" disabled={busy} onClick={() => void send({ type: "ready", ready: !player.ready })}><Check size={16} />{player.ready ? "Queued and ready" : "Ready for next game"}</button>}</div><div className="roster">{waiting.map((person, index) => <Person key={person.id} person={person} view={view} controls={host && !match ? seatControl(person) : <span className="person-status">#{index + 1} {person.ready ? "Ready" : "Waiting"}</span>} />)}</div></section>}
    {host && !match && view.players.filter((person) => person.id !== view.you && person.role !== "display").length > 0 && <div className="queue"><label className="field">Pass hosting<select aria-label="Pass hosting" value="" disabled={busy} onChange={(event) => { if (event.target.value) void send({ type: "host", playerId: event.target.value }); }}><option value="">Keep hosting</option>{view.players.filter((person) => person.id !== view.you && person.role !== "display").map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label></div>}
    {settingsOpen && <SettingsDialog view={view} busy={busy} send={send} close={() => setSettingsOpen(false)} editPracticeSettings={editPracticeSettings} saveError={error} />}
    {shareOpen && <ShareDialog code={view.code} close={() => setShareOpen(false)} />}
  </main></div>;
}