import { defaultSettings, type Action, type Card, type Color, type Player, type Room, type Team, type View } from "./types";
import { normalizeWord, wordPool } from "./word-packs";

export const otherTeam = (team: Team): Team => team === "red" ? "blue" : "red";
const active = (player: Player) => player.role === "guesser" || player.role === "spymaster";
const seats = [
  { team: "red", role: "guesser" }, { team: "blue", role: "guesser" },
  { team: "red", role: "spymaster" }, { team: "blue", role: "spymaster" },
] as const;

export function shuffle<Value>(values: Value[], random: () => number = Math.random) {
  const shuffled = [...values];
  for (let index = shuffled.length - 1; index > 0; index--) {
    const target = Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[target]] = [shuffled[target], shuffled[index]];
  }
  return shuffled;
}

export function createRoom(code: string, id: string, name: string, now: number): Room {
  const room: Room = { code, hostId: id, players: [], settings: { ...defaultSettings }, match: null, version: 0, round: 0, wins: { red: 0, blue: 0 }, recentWords: [], actionIds: [], createdAt: now };
  return joinRoom(room, id, name, false, now);
}

export function joinRoom(previous: Room, id: string, name: string, display: boolean, now: number): Room {
  const room = structuredClone(previous);
  const existing = room.players.find((player) => player.id === id);
  if (existing) { existing.lastSeen = now; return room; }
  if (room.players.length >= 40) throw new Error("This room is full (40 guests).");
  if (!name.trim() || name.trim().length > 20) throw new Error("Use a nickname of 1-20 characters.");
  const player: Player = { id, name: name.trim(), role: display ? "display" : "queued", team: null, captain: false, ready: false, joinedAt: now, lastSeen: now };
  if (!display && !room.match) {
    const vacant = seats.find((seat) => !room.players.some((person) => person.team === seat.team && person.role === seat.role));
    if (vacant) { Object.assign(player, vacant); player.captain = vacant.role === "guesser"; }
    else if (room.settings.overflow === "teams") {
      player.role = "guesser";
      player.team = room.players.filter((person) => person.team === "red").length <= room.players.filter((person) => person.team === "blue").length ? "red" : "blue";
    }
  }
  room.players.push(player);
  return room;
}

export function remaining(room: Pick<Room, "match">, team: Team) {
  return room.match?.cards.filter((card) => card.color === team && !card.revealed).length ?? 0;
}

function finish(room: Room, winner: Team, reason: string) {
  const match = room.match!;
  match.phase = "finished"; match.winner = winner; match.reason = reason;
  match.deadline = null; match.paused = false; room.wins[winner]++;
}

function beginTurn(room: Room, now: number) {
  const match = room.match!;
  match.phase = "clue"; match.guessesLeft = 0; match.turnStarted = now;
  const settings = room.settings;
  const seconds = settings.timer === "off" ? null : settings.timer === "bank" ? match.banks[match.team] / 1000 : settings.timer === "turn" ? settings.turnSeconds : settings.clueSeconds;
  match.deadline = seconds === null ? null : now + seconds * 1000;
}

function endTurn(room: Room, now: number) {
  const match = room.match!;
  if (room.settings.timer === "bank") match.banks[match.team] = Math.max(0, match.banks[match.team] - (now - match.turnStarted));
  if (room.settings.timer === "bank" && match.banks[match.team] <= 0) { finish(room, otherTeam(match.team), "Time bank empty"); return; }
  match.team = otherTeam(match.team); match.turn++;
  beginTurn(room, now);
}

export function settleRoom(previous: Room, now: number): Room {
  const room = structuredClone(previous);
  const match = room.match;
  if (match && match.phase !== "finished" && !match.paused && match.deadline !== null && now >= match.deadline) {
    if (room.settings.timer === "bank") finish(room, otherTeam(match.team), "Time bank empty");
    else endTurn(room, now);
  }
  return room;
}

function arrangeCaptains(room: Room) {
  for (const team of ["red", "blue"] as const) {
    const guessers = room.players.filter((person) => person.team === team && person.role === "guesser");
    guessers.forEach((person, index) => { person.captain = index === 0; });
  }
}

export function applyAction(previous: Room, id: string, action: Action, now: number, random: () => number = Math.random): Room {
  const room = structuredClone(previous);
  const player = room.players.find((person) => person.id === id);
  if (!player || player.role === "display") throw new Error("This screen cannot control the game.");
  player.lastSeen = now;
  const host = () => { if (id !== room.hostId) throw new Error("Only the host can do that."); };
  const lobby = () => { if (room.match) throw new Error("Finish this round before changing seats or settings."); };
  const playing = () => {
    if (!room.match || room.match.phase === "finished") throw new Error("No active round.");
    if (room.match.paused) throw new Error("The game is paused.");
    if (room.match.deadline !== null && now >= room.match.deadline) throw new Error("Time is up. Refreshing the turn.");
    if (player.team !== room.match.team) throw new Error("It is the other team's turn.");
  };
  switch (action.type) {
    case "ready":
      if (room.match && active(player)) throw new Error("Already playing.");
      player.ready = action.ready; break;
    case "settings": {
      host(); lobby(); wordPool(action.settings); room.settings = action.settings;
      if (action.settings.overflow === "queue") {
        for (const team of ["red", "blue"] as const) {
          room.players.filter((person) => person.team === team && person.role === "guesser").slice(1).forEach((person) => { person.role = "queued"; person.team = null; person.captain = false; });
        }
      } else {
        room.players.filter((person) => person.role === "queued").forEach((person) => {
          person.role = "guesser"; person.team = room.players.filter((candidate) => candidate.team === "red").length <= room.players.filter((candidate) => candidate.team === "blue").length ? "red" : "blue";
        });
      }
      arrangeCaptains(room); break;
    }
    case "seat": {
      host(); lobby();
      const target = room.players.find((person) => person.id === action.playerId && person.role !== "display");
      if (!target) throw new Error("Player not found.");
      const occupant = room.players.find((person) => person.id !== target.id && person.team === action.team && person.role === action.role && (action.role === "spymaster" || room.settings.overflow === "queue"));
      if (occupant) { occupant.team = target.team; occupant.role = target.role; occupant.ready = false; }
      target.team = action.team; target.role = action.role; target.ready = false;
      arrangeCaptains(room); break;
    }
    case "start": {
      host(); lobby();
      for (const team of ["red", "blue"] as const) {
        if (room.players.filter((person) => person.team === team && person.role === "spymaster").length !== 1 || !room.players.some((person) => person.team === team && person.role === "guesser")) throw new Error("Each team needs one spymaster and at least one guesser.");
      }
      if (room.players.some((person) => active(person) && (!person.ready || now - person.lastSeen > 90_000))) throw new Error("All seated players must be connected and ready.");
      const pool = wordPool(room.settings);
      const fresh = pool.filter((word) => !room.recentWords.includes(word));
      const words = shuffle(fresh.length >= 25 ? fresh : pool, random).slice(0, 25);
      const starter: Team = random() < 0.5 ? "red" : "blue";
      const assassins = room.settings.rule === "double" ? 2 : 1;
      const colors: Color[] = [...Array<Color>(9).fill(starter), ...Array<Color>(8).fill(otherTeam(starter)), ...Array<Color>(8 - assassins).fill("neutral"), ...Array<Color>(assassins).fill("assassin")];
      const shuffledColors = shuffle(colors, random);
      const cards: Card[] = words.map((word, index) => ({ word, color: shuffledColors[index], revealed: false }));
      room.match = { cards, phase: "clue", team: starter, starter, turn: 1, clues: [], guessesLeft: 0, deadline: null, turnStarted: now, banks: { red: room.settings.bankSeconds * 1000, blue: room.settings.bankSeconds * 1000 }, paused: false, pausedRemaining: null, pausedAt: null, winner: null, reason: null };
      room.round++; room.recentWords = [...room.recentWords, ...words].slice(-100);
      beginTurn(room, now); break;
    }
    case "clue": {
      playing(); const match = room.match!;
      if (player.role !== "spymaster" || match.phase !== "clue") throw new Error("Only the current spymaster can give a clue.");
      const word = normalizeWord(action.word);
      if (!/^[A-Z][A-Z'-]*$/.test(word)) throw new Error("Give a single-word clue.");
      if (match.cards.some((card) => !card.revealed && normalizeWord(card.word) === word)) throw new Error("That word is on the board.");
      if (room.settings.rule === "stakes" && (action.count < 1 || action.count > remaining(room, match.team))) throw new Error("High Stakes needs an exact count from 1 to your remaining agents.");
      match.clues.push({ team: match.team, word, count: action.count, guesses: [] });
      match.phase = "guess";
      match.guessesLeft = action.count <= 0 ? 25 : action.count + (room.settings.rule === "stakes" ? 0 : 1);
      if (room.settings.timer === "separate") match.deadline = now + room.settings.guessSeconds * 1000;
      break;
    }
    case "guess": {
      playing(); const match = room.match!;
      if (player.role !== "guesser" || !player.captain || match.phase !== "guess") throw new Error("Only the current team's guess captain can reveal.");
      const card = match.cards[action.index];
      if (!card || card.revealed) throw new Error("Choose an unrevealed word.");
      card.revealed = true; match.guessesLeft--;
      match.clues[match.clues.length - 1].guesses.push({ word: card.word, color: card.color });
      if (card.color === "assassin") finish(room, otherTeam(match.team), "Assassin revealed");
      else if ((card.color === "red" || card.color === "blue") && remaining(room, card.color) === 0) finish(room, card.color, "All agents found");
      else if (card.color !== match.team || match.guessesLeft === 0) endTurn(room, now);
      break;
    }
    case "end": {
      playing(); const match = room.match!;
      if (player.role !== "guesser" || !player.captain || match.phase !== "guess") throw new Error("Only the guess captain can end guessing.");
      if (room.settings.rule === "stakes") throw new Error("High Stakes: commit to the whole count.");
      if (!match.clues[match.clues.length - 1].guesses.length) throw new Error("Make at least one guess first.");
      endTurn(room, now); break;
    }
    case "pause":
      host();
      if (!room.match || room.match.phase === "finished" || room.match.paused) throw new Error("No running clock to pause.");
      room.match.paused = true; room.match.pausedAt = now;
      room.match.pausedRemaining = room.match.deadline === null ? null : Math.max(0, room.match.deadline - now);
      room.match.deadline = null; break;
    case "resume":
      host();
      if (!room.match?.paused) throw new Error("Not paused.");
      room.match.turnStarted += now - room.match.pausedAt!;
      room.match.deadline = room.match.pausedRemaining === null ? null : now + room.match.pausedRemaining;
      room.match.paused = false; room.match.pausedAt = null; room.match.pausedRemaining = null; break;
    case "lobby": {
      host();
      if (room.match && room.match.phase !== "finished" && !room.match.paused) throw new Error("Pause or finish the round first.");
      room.match = null;
      const incumbents = room.players.filter(active);
      const waiting = room.players.filter((person) => person.role === "queued" && person.ready && now - person.lastSeen < 90_000).sort((first, second) => first.joinedAt - second.joinedAt);
      if (action.rotate) {
        const picked = [...waiting, ...incumbents.filter((person) => now - person.lastSeen < 90_000)].slice(0, 4);
        room.players.filter((person) => person.role !== "display").forEach((person) => {
          if (active(person)) person.joinedAt = now;
          person.role = "queued"; person.team = null; person.captain = false;
        });
        picked.forEach((person, index) => Object.assign(person, seats[(index + 2) % 4], { captain: seats[(index + 2) % 4].role === "guesser" }));
        if (room.settings.overflow === "teams") {
          room.players.filter((person) => person.role === "queued" && person.ready && now - person.lastSeen < 90_000).forEach((person) => {
            person.role = "guesser"; person.team = room.players.filter((candidate) => candidate.team === "red").length <= room.players.filter((candidate) => candidate.team === "blue").length ? "red" : "blue";
          });
        }
      }
      room.players.forEach((person) => { if (active(person)) person.ready = false; });
      arrangeCaptains(room); break;
    }
    case "leave":
      if (room.match && active(player)) throw new Error("Your seat is reserved until this round ends.");
      if (id === room.hostId) throw new Error("Pass hosting before leaving.");
      room.players = room.players.filter((person) => person.id !== id); arrangeCaptains(room); break;
    case "host": {
      host(); const target = room.players.find((person) => person.id === action.playerId && person.role !== "display");
      if (!target) throw new Error("Choose a player to host.");
      room.hostId = target.id; break;
    }
  }
  return room;
}

export function publicView(room: Room, id: string, now: number, display = false): View {
  const player = room.players.find((person) => person.id === id);
  if (id && !player) throw new Error("Join this room first.");
  const keyVisible = !display && player?.role === "spymaster";
  const { recentWords, actionIds, match, ...publicRoom } = room;
  void recentWords; void actionIds;
  return {
    ...publicRoom, settings: { ...room.settings, customWords: id === room.hostId && !display ? room.settings.customWords : [] },
    players: room.players.map((person) => ({ ...person })), you: id, serverNow: now, keyVisible: Boolean(keyVisible),
    match: match ? { ...match, cards: match.cards.map((card) => ({ word: card.word, revealed: card.revealed, color: card.revealed || keyVisible || match.phase === "finished" ? card.color : null })) } : null,
  };
}