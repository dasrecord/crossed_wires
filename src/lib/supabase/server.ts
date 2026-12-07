import "server-only";
import { createClient } from "@supabase/supabase-js";
import { randomInt } from "node:crypto";
import { applyAction, createRoom, joinRoom, publicView, settleRoom } from "@/lib/game/engine";
import { actionSchema, type Room, type View } from "@/lib/game/types";
import { z } from "zod";

export class RequestError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

function adminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new RequestError("Connect Supabase before creating a room. Follow README setup.", 503);
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export async function identity(request: Request) {
  const token = request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!token || token.length > 4096) throw new RequestError("Join as a guest first.", 401);
  const { data, error } = await adminClient().auth.getUser(token);
  if (error || !data.user) throw new RequestError("Your guest session expired. Reload to reconnect.", 401);
  return data.user.id;
}

export async function readBody(request: Request) {
  const body = await request.text();
  if (body.length > 20_000) throw new RequestError("That request is too large.", 413);
  try { return JSON.parse(body); } catch { throw new RequestError("Invalid request."); }
}

async function limit(id: string, bucket: string, maximum: number, seconds = 60) {
  const { data, error } = await adminClient().rpc("take_request", { p_user: id, p_bucket: bucket, p_limit: maximum, p_seconds: seconds });
  if (error) throw new RequestError("Database setup is incomplete. Apply the Supabase migration.", 503);
  if (!data) throw new RequestError("Too many requests. Try again shortly.", 429);
}

async function loadRoom(code: string): Promise<Room> {
  if (!/^[A-Z2-9]{6}$/.test(code)) throw new RequestError("Check the six-character room code.", 404);
  const { data, error } = await adminClient().from("room_states").select("state").eq("code", code).maybeSingle();
  if (error) throw new RequestError("Could not load this room. Check Supabase setup.", 503);
  if (!data) throw new RequestError("Room not available. Check its code.", 404);
  return data.state as Room;
}

async function commit(previous: number, room: Room) {
  room.version = previous + 1;
  const { data, error } = await adminClient().rpc("commit_room", { p_code: room.code, p_expected: previous, p_state: room, p_snapshot: publicView(room, "", Date.now(), true) });
  if (error) throw new RequestError("Could not save the room. Check database setup.", 503);
  return data === true;
}

export async function newRoom(id: string, input: unknown) {
  const { name } = z.object({ name: z.string().trim().min(1).max(20) }).parse(input);
  await limit(id, "create", 5, 3600);
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  for (let attempt = 0; attempt < 6; attempt++) {
    const code = Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join("");
    const room = createRoom(code, id, name, Date.now());
    if (await commit(-1, room)) return publicView(room, id, Date.now());
  }
  throw new RequestError("Could not create a room. Try again.", 503);
}

export async function enterRoom(code: string, id: string, input: unknown) {
  const { name, display } = z.object({ name: z.string().trim().min(1).max(20), display: z.boolean().default(false) }).parse(input);
  await limit(id, "join", 30);
  for (let attempt = 0; attempt < 6; attempt++) {
    const previous = await loadRoom(code);
    const room = joinRoom(settleRoom(previous, Date.now()), id, name, display, Date.now());
    if (await commit(previous.version, room)) return publicView(room, id, Date.now(), display);
  }
  throw new RequestError("The lobby changed. Please join again.", 409);
}

function touch(room: Room, id: string, now: number) {
  const player = room.players.find((person) => person.id === id);
  if (!player) throw new RequestError("Join this room first.", 403);
  if (now - player.lastSeen > 15_000) player.lastSeen = now;
  const host = room.players.find((person) => person.id === room.hostId);
  if (!host || now - host.lastSeen > 90_000) {
    const replacement = room.players.find((person) => person.role !== "display" && now - person.lastSeen < 30_000);
    if (replacement) room.hostId = replacement.id;
  }
  if (room.match && room.match.phase !== "finished" && !room.match.paused && room.players.some((person) => person.role === "spymaster" && now - person.lastSeen > 90_000)) {
    room.match.paused = true; room.match.pausedAt = now;
    room.match.pausedRemaining = room.match.deadline === null ? null : Math.max(0, room.match.deadline - now);
    room.match.deadline = null;
  }
  return room;
}

export async function roomView(code: string, id: string, display: boolean): Promise<View> {
  await limit(id, "read", 120);
  for (let attempt = 0; attempt < 6; attempt++) {
    const previous = await loadRoom(code);
    const now = Date.now(); const room = touch(settleRoom(previous, now), id, now);
    if (JSON.stringify(room) === JSON.stringify(previous) || await commit(previous.version, room)) return publicView(room, id, now, display);
  }
  throw new RequestError("The room is busy. Reconnecting.", 409);
}

export async function move(code: string, id: string, input: unknown) {
  const { action, version, actionId } = z.object({ action: actionSchema, version: z.number().int().nonnegative(), actionId: z.uuid() }).parse(input);
  await limit(id, "move", 90);
  const previous = await loadRoom(code);
  if (!previous.players.some((person) => person.id === id)) throw new RequestError("Join this room first.", 403);
  if (previous.actionIds.includes(`${id}:${actionId}`)) return publicView(previous, id, Date.now());
  if (previous.version !== version) throw new RequestError("The room changed. Check the board and try again.", 409);
  const now = Date.now();
  const settled = settleRoom(previous, now);
  if (JSON.stringify(settled) !== JSON.stringify(previous)) {
    await commit(previous.version, settled);
    throw new RequestError("Time is up. Check the new turn.", 409);
  }
  const room = applyAction(previous, id, action, now, () => randomInt(0x100000000) / 0x100000000);
  room.actionIds = [...room.actionIds, `${id}:${actionId}`].slice(-100);
  if (!await commit(previous.version, room)) throw new RequestError("Another move landed first. Check the board.", 409);
  return publicView(room, id, now);
}

export function errorResponse(error: unknown) {
  const status = error instanceof RequestError ? error.status : 400;
  const message = error instanceof z.ZodError ? "Check the values and try again." : error instanceof Error ? error.message : "Could not complete that request.";
  return Response.json({ error: message }, { status, headers: { "Cache-Control": "private, no-store, max-age=0" } });
}

export function viewResponse(view: View) {
  return Response.json(view, { headers: { "Cache-Control": "private, no-store, max-age=0", Vary: "Authorization" } });
}