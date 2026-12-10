"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { applyAction, createRoom, joinRoom, publicView, settleRoom } from "@/lib/game/engine";
import { settingsSchema, type Action, type Settings } from "@/lib/game/types";
import { GameSurface } from "./game-surface";

const practiceSettingsKey = "crossed-wires-practice-settings";
const subscribe = () => () => {};

function practiceRoom(settings?: Settings) {
  const now = Date.now(); let room = createRoom("ABCDEF", "red-guess", "Kayla", now);
  for (const [id, name] of [["blue-guess", "Alex"], ["red-master", "Sam"], ["blue-master", "Jo"]]) room = joinRoom(room, id, name, false, now);
  room = joinRoom(room, "tv", "Display", true, now);
  if (settings) room = applyAction(room, "red-guess", { type: "settings", settings }, now);
  for (const person of room.players.filter((person) => person.role !== "display")) room = applyAction(room, person.id, { type: "ready", ready: true }, now);
  room = applyAction(room, "red-guess", { type: "start" }, now, () => .25);
  const sampleClues = ["WANDER", ...Array.from({ length: 26 }, (_, index) => `PRACTICE${String.fromCharCode(65 + index)}`)];
  const word = sampleClues.find((clue) => !room.match!.cards.some((card) => card.word === clue))!;
  return applyAction(room, "red-master", { type: "clue", word, count: 3 }, now);
}

function initialRoom() {
  try {
    const saved = localStorage.getItem(practiceSettingsKey);
    if (saved) return practiceRoom(settingsSchema.parse(JSON.parse(saved)));
  } catch { return practiceRoom(); }
  return practiceRoom();
}

export function PracticeScreen() {
  const mounted = useSyncExternalStore(subscribe, () => true, () => false);
  return mounted ? <PracticeSession /> : <div className="loading">Loading practice...</div>;
}

function PracticeSession() {
  const [room, setRoom] = useState(initialRoom); const [id, setId] = useState("red-guess"); const [error, setError] = useState("");
  const [serverNow, setServerNow] = useState(() => Date.now());
  useEffect(() => {
    const interval = setInterval(() => {
      const now = Date.now(); setServerNow(now);
      setRoom((previous) => { const next = settleRoom(previous, now); return JSON.stringify(next) === JSON.stringify(previous) ? previous : next; });
    }, 500);
    return () => clearInterval(interval);
  }, []);
  async function send(action: Action) {
    try {
      const now = Date.now(); const previous = structuredClone(room);
      previous.players.forEach((person) => { person.lastSeen = now; });
      const next = applyAction(previous, id, action, now, () => .25);
      if (action.type === "settings") {
        try { localStorage.setItem(practiceSettingsKey, JSON.stringify(next.settings)); }
        catch { throw new Error("Could not save practice settings in this browser. Check your browser storage permissions."); }
      }
      next.version++; setRoom(next); setError(""); return true;
    } catch (error) { setError(error instanceof Error ? error.message : "Could not make that move."); return false; }
  }
  function editSettings() {
    if (!window.confirm("End this practice round and change settings?")) return;
    const now = Date.now(); let next = structuredClone(room);
    next.players.forEach((person) => { person.lastSeen = now; });
    if (next.match && next.match.phase !== "finished" && !next.match.paused) next = applyAction(next, next.hostId, { type: "pause" }, now);
    next = applyAction(next, next.hostId, { type: "lobby", rotate: false }, now);
    next.version++; setRoom(next); setId(next.hostId); setError("");
  }
  const view = publicView({ ...room, players: room.players.map((person) => ({ ...person, lastSeen: serverNow })) }, id, serverNow, id === "tv");
  return <GameSurface view={view} busy={false} error={error} send={send} display={id === "tv"} editPracticeSettings={editSettings} practiceControls={<label className="toolbar"><span className="muted">View as</span><select aria-label="Practice player" value={id} onChange={(event) => { setId(event.target.value); setError(""); }}>{room.players.map((person) => <option key={person.id} value={person.id}>{person.name} / {person.role === "display" ? "Display" : `${person.team} ${person.role}`}</option>)}</select></label>} />;
}