import { describe, expect, it } from "vitest";
import { applyAction, createRoom, joinRoom, publicView, remaining, settleRoom } from "./engine";
import { defaultSettings, type Action, type Room } from "./types";
import { packs, wordPool } from "./word-packs";

function lobby() {
  let room = createRoom("ABCDEF", "red-guess", "Kayla", 1000);
  for (const [id, name] of [["blue-guess", "Alex"], ["red-master", "Sam"], ["blue-master", "Jo"]]) room = joinRoom(room, id, name, false, 1000);
  for (const player of room.players) room = applyAction(room, player.id, { type: "ready", ready: true }, 1000);
  return room;
}
function game(overrides = {}) {
  const room = lobby(); room.settings = { ...defaultSettings, ...overrides };
  return applyAction(room, "red-guess", { type: "start" }, 1000, () => 0.25);
}
function act(room: Room, id: string, action: Action, now = 2000) { return applyAction(room, id, action, now); }
function clued(overrides = {}, count = 2) { return act(game(overrides), "red-master", { type: "clue", word: "TOGETHER", count }); }

describe("board and privacy", () => {
  it("generates exact classic and double distributions", () => {
    for (const rule of ["classic", "double"] as const) {
      const room = game({ rule });
      expect(room.match!.cards).toHaveLength(25);
      expect(remaining(room, "red")).toBe(9); expect(remaining(room, "blue")).toBe(8);
      expect(room.match!.cards.filter((card) => card.color === "assassin")).toHaveLength(rule === "double" ? 2 : 1);
      expect(new Set(room.match!.cards.map((card) => card.word)).size).toBe(25);
    }
  });
  it("never projects an unrevealed key to guessers, host, spectators, or displays", () => {
    let room = game(); room = joinRoom(room, "guest", "Guest", false, 1000);
    room = joinRoom(room, "tv", "TV", true, 1000);
    for (const id of ["red-guess", "blue-guess", "guest", "tv"]) {
      const view = publicView(room, id, 1000);
      expect(view.match!.cards.every((card) => card.color === null)).toBe(true);
      expect(view).not.toHaveProperty("recentWords"); expect(view).not.toHaveProperty("actionIds");
    }
    for (const id of ["red-master", "blue-master"]) expect(publicView(room, id, 1000).match!.cards.every((card) => card.color !== null)).toBe(true);
    expect(publicView(room, "red-master", 1000, true).match!.cards.every((card) => card.color === null)).toBe(true);
    expect(() => publicView(room, "outsider", 1000)).toThrow("Join");
  });
  it("validates every built-in pack and rejects duplicate custom pools", () => {
    for (const pack of Object.keys(packs) as (keyof typeof packs)[]) expect(wordPool({ ...defaultSettings, pack }).length).toBeGreaterThanOrEqual(25);
    expect(() => wordPool({ ...defaultSettings, pack: "custom", customWords: Array(25).fill("SAME") })).toThrow("25 different");
  });
});
describe("classic rules", () => {
  it("rejects unauthorized guesses without mutating input", () => {
    const room = clued(); const before = structuredClone(room);
    expect(() => act(room, "red-master", { type: "guess", index: 0 })).toThrow("captain");
    expect(() => act(room, "blue-guess", { type: "guess", index: 0 })).toThrow("other team's");
    expect(room).toEqual(before);
  });
  it("allows count+1 guesses and ends on a neutral or opponent", () => {
    let room = clued(); expect(room.match!.guessesLeft).toBe(3);
    const own = room.match!.cards.findIndex((card) => card.color === "red");
    room = act(room, "red-guess", { type: "guess", index: own }); expect(room.match!.team).toBe("red");
    const neutral = room.match!.cards.findIndex((card) => card.color === "neutral");
    room = act(room, "red-guess", { type: "guess", index: neutral }); expect(room.match!.team).toBe("blue");
  });
  it("assassin loses and final opposing agent awards the opponent immediately", () => {
    const room = clued(); const assassin = room.match!.cards.findIndex((card) => card.color === "assassin");
    expect(act(room, "red-guess", { type: "guess", index: assassin }).match!.winner).toBe("blue");
    const opponents = room.match!.cards.filter((card) => card.color === "blue");
    opponents.slice(1).forEach((card) => { card.revealed = true; });
    const last = room.match!.cards.indexOf(opponents[0]);
    expect(act(room, "red-guess", { type: "guess", index: last }).match!.winner).toBe("blue");
  });
  it("enforces clue legality, first guess, and zero/unlimited counts", () => {
    const room = game();
    expect(() => act(room, "red-master", { type: "clue", word: room.match!.cards[0].word, count: 2 })).toThrow("board");
    expect(() => act(room, "red-master", { type: "clue", word: "TWO WORDS", count: 2 })).toThrow("single-word");
    expect(() => act(clued(), "red-guess", { type: "end" })).toThrow("at least one");
    for (const count of [0, -1]) expect(clued({}, count).match!.guessesLeft).toBe(25);
  });
  it("high stakes removes bonus and early stop", () => {
    let room = clued({ rule: "stakes" }); expect(room.match!.guessesLeft).toBe(2);
    expect(() => act(room, "red-guess", { type: "end" })).toThrow("whole count");
    expect(() => clued({ rule: "stakes" }, 0)).toThrow("exact count");
    const own = room.match!.cards.map((card, index) => ({ ...card, index })).filter((card) => card.color === "red");
    room = act(room, "red-guess", { type: "guess", index: own[0].index });
    room = act(room, "red-guess", { type: "guess", index: own[1].index }); expect(room.match!.team).toBe("blue");
  });
});
describe("timers and seats", () => {
  it("settles expiry once, rejects late guesses, and preserves paused time", () => {
    let room = game({ timer: "separate", clueSeconds: 30, guessSeconds: 45 });
    expect(room.match!.deadline).toBe(31_000);
    room = act(room, "red-master", { type: "clue", word: "TOGETHER", count: 2 }, 20_000);
    expect(room.match!.deadline).toBe(65_000);
    room = act(room, "red-guess", { type: "pause" }, 30_000);
    room = settleRoom(room, 200_000); expect(room.match!.team).toBe("red");
    room = act(room, "red-guess", { type: "resume" }, 200_000); expect(room.match!.deadline).toBe(235_000);
    expect(() => act(room, "red-guess", { type: "guess", index: 0 }, 235_000)).toThrow("Time is up");
    room = settleRoom(room, 235_000); expect(room.match!.team).toBe("blue");
    expect(settleRoom(room, 235_000).match!.turn).toBe(2);
  });
  it("shares turn clocks and charges banks without charging pause", () => {
    const turn = clued({ timer: "turn", turnSeconds: 60 }); expect(turn.match!.deadline).toBe(61_000);
    let room = game({ timer: "bank", bankSeconds: 60 });
    room = act(room, "red-guess", { type: "pause" }, 11_000);
    room = act(room, "red-guess", { type: "resume" }, 111_000);
    expect(room.match!.deadline).toBe(161_000);
    expect(settleRoom(room, 161_000).match!.winner).toBe("blue");
  });
  it("queues overflow, freezes roles, and rotates ready guests only onto fresh boards", () => {
    let room = game(); room = joinRoom(room, "fifth", "Pat", false, 1000);
    expect(room.players.find((person) => person.id === "fifth")!.role).toBe("queued");
    expect(() => act(room, "red-guess", { type: "seat", playerId: "fifth", team: "red", role: "spymaster" })).toThrow("Finish");
    room = act(room, "fifth", { type: "ready", ready: true });
    room = act(room, "red-master", { type: "clue", word: "TOGETHER", count: 1 });
    room = act(room, "red-guess", { type: "guess", index: room.match!.cards.findIndex((card) => card.color === "assassin") });
    room = act(room, "red-guess", { type: "lobby", rotate: true });
    expect(room.match).toBeNull(); expect(room.players.find((person) => person.id === "fifth")!.role).toBe("spymaster");
  });
  it("expanded teams still have two spymasters and two captains", () => {
    let room = lobby(); room = act(room, "red-guess", { type: "settings", settings: { ...defaultSettings, overflow: "teams" } });
    room = joinRoom(room, "extra", "Pat", false, 1000);
    expect(room.players.filter((person) => person.role === "spymaster")).toHaveLength(2);
    expect(room.players.filter((person) => person.captain)).toHaveLength(2);
    expect(room.players.find((person) => person.id === "extra")!.role).toBe("guesser");
  });
  it("abandons only a paused round without awarding a win or retaining its key", () => {
    let room = game();
    expect(() => act(room, "red-guess", { type: "lobby", rotate: false })).toThrow("Pause or finish");
    room = act(room, "red-guess", { type: "pause" });
    room = act(room, "red-guess", { type: "lobby", rotate: false });
    expect(room.match).toBeNull(); expect(room.wins).toEqual({ red: 0, blue: 0 });
    expect(publicView(room, "red-guess", 2000).match).toBeNull();
  });
  it("puts rotated incumbents behind older waiting players", () => {
    let room = game();
    for (const id of ["fifth", "sixth", "seventh", "eighth", "ninth"]) {
      room = joinRoom(room, id, id, false, 1500);
      room = act(room, id, { type: "ready", ready: true });
    }
    room = act(room, "red-guess", { type: "pause" });
    room = act(room, "red-guess", { type: "lobby", rotate: true }, 3000);
    const queue = room.players.filter((person) => person.role === "queued").sort((first, second) => first.joinedAt - second.joinedAt);
    expect(queue[0].id).toBe("ninth");
  });
});