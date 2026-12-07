import { z } from "zod";

export type Team = "red" | "blue";
export type Color = Team | "neutral" | "assassin";
export type Role = "spymaster" | "guesser" | "queued" | "display";

export const settingsSchema = z.object({
  rule: z.enum(["classic", "double", "stakes"]).default("classic"),
  pack: z.enum(["everyday", "holiday", "food", "movies", "custom"]).default("everyday"),
  customWords: z.array(z.string().trim().min(1).max(14)).max(500).default([]),
  overflow: z.enum(["queue", "teams"]).default("queue"),
  timer: z.enum(["off", "separate", "turn", "bank"]).default("off"),
  clueSeconds: z.number().int().min(10).max(600).default(60),
  guessSeconds: z.number().int().min(10).max(600).default(90),
  turnSeconds: z.number().int().min(15).max(900).default(120),
  bankSeconds: z.number().int().min(30).max(3600).default(600),
});
export type Settings = z.infer<typeof settingsSchema>;
export const defaultSettings = settingsSchema.parse({});

export const actionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("ready"), ready: z.boolean() }),
  z.object({ type: z.literal("settings"), settings: settingsSchema }),
  z.object({ type: z.literal("seat"), playerId: z.string().min(1), team: z.enum(["red", "blue"]), role: z.enum(["spymaster", "guesser"]) }),
  z.object({ type: z.literal("start") }),
  z.object({ type: z.literal("clue"), word: z.string().trim().min(1).max(30), count: z.number().int().min(-1).max(25) }),
  z.object({ type: z.literal("guess"), index: z.number().int().min(0).max(24) }),
  z.object({ type: z.literal("end") }),
  z.object({ type: z.literal("pause") }),
  z.object({ type: z.literal("resume") }),
  z.object({ type: z.literal("lobby"), rotate: z.boolean().default(false) }),
  z.object({ type: z.literal("leave") }),
  z.object({ type: z.literal("host"), playerId: z.string().min(1) }),
]);
export type Action = z.infer<typeof actionSchema>;
export type Player = {
  id: string; name: string; role: Role; team: Team | null;
  captain: boolean; ready: boolean; joinedAt: number; lastSeen: number;
};
export type Card = { word: string; color: Color; revealed: boolean };
export type Clue = { team: Team; word: string; count: number; guesses: { word: string; color: Color }[] };
export type Match = {
  cards: Card[]; phase: "clue" | "guess" | "finished"; team: Team;
  starter: Team; turn: number; clues: Clue[]; guessesLeft: number;
  deadline: number | null; turnStarted: number; banks: Record<Team, number>;
  paused: boolean; pausedRemaining: number | null; pausedAt: number | null;
  winner: Team | null; reason: string | null;
};
export type Room = {
  code: string; hostId: string; players: Player[]; settings: Settings;
  match: Match | null; version: number; round: number;
  wins: Record<Team, number>; recentWords: string[]; actionIds: string[];
  createdAt: number;
};
export type View = Omit<Room, "match" | "recentWords" | "actionIds"> & {
  match: (Omit<Match, "cards"> & { cards: { word: string; color: Color | null; revealed: boolean }[] }) | null;
  you: string; keyVisible: boolean; serverNow: number;
};