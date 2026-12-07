import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { applyAction, createRoom, joinRoom, publicView } from "../game/engine";
import type { Room } from "../game/types";

const ids = ["00000000-0000-4000-8000-000000000001", "00000000-0000-4000-8000-000000000002", "00000000-0000-4000-8000-000000000003", "00000000-0000-4000-8000-000000000004", "00000000-0000-4000-8000-000000000005"];
let db: PGlite;
let room: Room;
async function commit(expected: number, next: Room) {
  return db.query<{ committed: boolean }>("select public.commit_room($1, $2, $3::jsonb, $4::jsonb) committed", [next.code, expected, JSON.stringify(next), JSON.stringify(publicView(next, "", Date.now(), true))]);
}
beforeAll(async () => {
  db = new PGlite();
  await db.exec("create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create table auth.users(id uuid primary key); create function auth.uid() returns uuid language sql as $$select current_setting('request.jwt.claim.sub', true)::uuid$$; grant usage on schema public, auth to anon, authenticated, service_role; grant execute on function auth.uid() to authenticated;");
  for (const id of ids) await db.query("insert into auth.users values($1)", [id]);
  await db.exec(readFileSync("supabase/migrations/001_game.sql", "utf8"));
  room = createRoom("ABCDEF", ids[0], "Kayla", Date.now());
  await commit(-1, room);
}, 60_000);
afterAll(async () => { await db?.close(); });

describe.sequential("Supabase database contracts", () => {
  it("denies private state and privileged RPCs to guests", async () => {
    await db.exec(`set role authenticated; set request.jwt.claim.sub = '${ids[0]}';`);
    await expect(db.query("select state from public.room_states")).rejects.toThrow(/permission denied/);
    await expect(db.query("select public.expire_room_clocks()")).rejects.toThrow(/permission denied/);
    await expect(db.query("select public.commit_room('ABCDEF', 0, '{}'::jsonb, '{}'::jsonb)")).rejects.toThrow(/permission denied/);
    const visible = await db.query<{ snapshot: { match: unknown } }>("select snapshot from public.room_updates");
    expect(visible.rows).toHaveLength(1);
    await db.exec(`set request.jwt.claim.sub = '${ids[4]}';`);
    expect((await db.query("select * from public.room_updates")).rows).toHaveLength(0);
    await db.exec("reset role;");
  });
  it("atomically rejects stale versions and duplicate room creation", async () => {
    expect((await commit(-1, room)).rows[0].committed).toBe(false);
    const next = structuredClone(room); next.version = 1;
    expect((await commit(0, next)).rows[0].committed).toBe(true);
    expect((await commit(0, next)).rows[0].committed).toBe(false);
    room = next;
  });
  it("publishes only sanitized cards and expires a timed round in Postgres", async () => {
    for (let index = 1; index < 4; index++) room = joinRoom(room, ids[index], `Guest ${index}`, false, Date.now());
    for (const person of room.players) room = applyAction(room, person.id, { type: "ready", ready: true }, Date.now());
    room.settings.timer = "separate"; room.settings.clueSeconds = 10;
    room = applyAction(room, ids[0], { type: "start" }, Date.now(), () => 0.25);
    room.version = 2; await commit(1, room);
    const update = await db.query<{ snapshot: ReturnType<typeof publicView> }>("select snapshot from room_updates");
    expect(update.rows[0].snapshot.match!.cards.every((card) => card.color === null)).toBe(true);
    room.match!.deadline = Date.now() - 1000; room.version = 3; await commit(2, room);
    expect((await db.query<{ total: number }>("select expire_room_clocks() total")).rows[0].total).toBe(1);
    const state = (await db.query<{ state: Room }>("select state from room_states")).rows[0].state;
    expect(state.version).toBe(4); expect(state.match!.team).toBe("blue");
    expect((await db.query<{ total: number }>("select expire_room_clocks() total")).rows[0].total).toBe(0);
    expect((await db.query<{ snapshot: ReturnType<typeof publicView> }>("select snapshot from room_updates")).rows[0].snapshot.match!.cards.every((card) => card.color === null)).toBe(true);
    room = state;
  });
  it("rate limits atomically and denies client writes", async () => {
    for (const expected of [true, true, false]) expect((await db.query<{ allowed: boolean }>("select take_request($1, 'test', 2, 60) allowed", [ids[0]])).rows[0].allowed).toBe(expected);
    await db.exec("set role authenticated;");
    await expect(db.query("update room_updates set snapshot = '{}'::jsonb")).rejects.toThrow(/permission denied/);
    await db.exec("reset role;");
  });
});