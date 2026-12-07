"use client";

import { useEffect, useState } from "react";
import { applyAction, createRoom, joinRoom, publicView, settleRoom } from "@/lib/game/engine";
import type { Action } from "@/lib/game/types";
import { GameSurface } from "./game-surface";

function practiceRoom() {
  const now = Date.now(); let room = createRoom("ABCDEF", "red-guess", "Kayla", now);
  for (const [id, name] of [["blue-guess", "Alex"], ["red-master", "Sam"], ["blue-master", "Jo"]]) room = joinRoom(room, id, name, false, now);
  room = joinRoom(room, "tv", "Display", true, now);
  for (const person of room.players.filter((person) => person.role !== "display")) room = applyAction(room, person.id, { type: "ready", ready: true }, now);
  room = applyAction(room, "red-guess", { type: "start" }, now, () => .25);
  return applyAction(room, "red-master", { type: "clue", word: "WANDER", count: 3 }, now);
}

export function PracticeScreen() {
  const [room, setRoom] = useState(practiceRoom); const [id, setId] = useState("red-guess"); const [error, setError] = useState("");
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
      const next = applyAction(previous, id, action, now, () => .25); next.version++; setRoom(next); setError(""); return true;
    } catch (error) { setError(error instanceof Error ? error.message : "Could not make that move."); return false; }
  }
  const view = publicView({ ...room, players: room.players.map((person) => ({ ...person, lastSeen: serverNow })) }, id, serverNow, id === "tv");
  return <GameSurface view={view} busy={false} error={error} send={send} display={id === "tv"} practiceControls={<label className="toolbar"><span className="muted">View as</span><select aria-label="Practice player" value={id} onChange={(event) => { setId(event.target.value); setError(""); }}>{room.players.map((person) => <option key={person.id} value={person.id}>{person.name} / {person.role === "display" ? "Display" : `${person.team} ${person.role}`}</option>)}</select></label>} />;
}