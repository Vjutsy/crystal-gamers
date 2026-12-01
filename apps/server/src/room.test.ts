import { GAME_ROOM, NO_INPUT, normalizeRoomCode } from "@cg/shared";
import { Client, type Room } from "@colyseus/sdk";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createGameServer } from "./app.ts";

const PORT = 26000 + Math.floor(Math.random() * 1000);
const URL = `ws://localhost:${PORT}`;
let server: ReturnType<typeof createGameServer>;

beforeAll(async () => {
  server = createGameServer();
  await server.listen(PORT);
});

afterAll(async () => {
  await server.gracefullyShutdown(false);
});

async function waitFor(check: () => boolean, ms = 3000) {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > ms) throw new Error("timed out waiting");
    await new Promise((r) => setTimeout(r, 20));
  }
}

// biome-ignore lint/suspicious/noExplicitAny: state is decoded dynamically by the SDK
type AnyRoom = Room<any, any>;
const players = (room: AnyRoom) => room.state?.players;
const me = (room: AnyRoom) => players(room)?.get(room.sessionId);

describe("game server", () => {
  it("answers the health check", async () => {
    const res = await fetch(`http://localhost:${PORT}/health`);
    expect(res.ok).toBe(true);
    expect(await res.json()).toMatchObject({ ok: true });
  });

  it("creates a room with a shareable 4-letter code; 3 more join by code, a 5th is refused", async () => {
    const host = await new Client(URL).create(GAME_ROOM, { name: "Host" });
    expect(normalizeRoomCode(host.roomId)).toBe(host.roomId);

    const guests = await Promise.all(
      [1, 2, 3].map((i) => new Client(URL).joinById(host.roomId, { name: `Guest ${i}` })),
    );
    await waitFor(() => players(host)?.size === 4);
    const slots = [...players(host).values()].map((p: { slot: number }) => p.slot).sort();
    expect(slots).toEqual([0, 1, 2, 3]);

    await expect(new Client(URL).joinById(host.roomId, {})).rejects.toThrow();

    for (const r of [host, ...guests]) await r.leave();
  });

  it("lets each player pick a hero, refuses a taken one, and reports taken heroes per room", async () => {
    const host = await new Client(URL).create(GAME_ROOM, { name: "Аня", hero: "erl" });
    await waitFor(() => me(host)?.hero === "erl");
    await expect(new Client(URL).joinById(host.roomId, { name: "Bo", hero: "erl" })).rejects.toThrow(
      /hero-taken/,
    );
    const guest = await new Client(URL).joinById(host.roomId, { name: "Bo", hero: "emi" });
    await waitFor(() => me(guest)?.hero === "emi");

    const info = (await (
      await fetch(`http://localhost:${PORT}/room/${host.roomId.toLowerCase()}`)
    ).json()) as {
      exists: boolean;
      taken: unknown[];
    };
    expect(info.exists).toBe(true);
    expect(info.taken).toEqual(
      expect.arrayContaining([
        { hero: "erl", name: "Аня" },
        { hero: "emi", name: "Bo" },
      ]),
    );
    expect((await fetch(`http://localhost:${PORT}/room/ZZZZ`)).status).toBe(404);

    // No pick: first free hero.
    const third = await new Client(URL).joinById(host.roomId, {});
    await waitFor(() => me(third)?.hero === "rubfir");
    for (const r of [host, guest, third]) await r.leave();
  });

  it("starts its counters at zero, so they count up (a NaN goes over the wire as 0)", async () => {
    const host = await new Client(URL).create(GAME_ROOM, { name: "Host" });
    await waitFor(() => (host.state?.tick ?? 0) > 5);
    expect(host.state.round).toBe(0);
    // Results counters (SPEC-0008) go over the wire from the start.
    expect(me(host)).toMatchObject({ falls: 0, knockouts: 0, revives: 0 });
    await host.leave();
  });

  it("marks a player as paused for the others, while the room keeps playing (SPEC-0008)", async () => {
    const host = await new Client(URL).create(GAME_ROOM, { name: "Host" });
    const guest = await new Client(URL).joinById(host.roomId, { name: "Guest" });
    await waitFor(() => players(guest)?.size === 2);
    guest.send("pause", true);
    await waitFor(() => players(host)?.get(guest.sessionId)?.paused === true);
    const tick = host.state.tick;
    await waitFor(() => host.state.tick > tick + 10);
    guest.send("pause", "yes please");
    await new Promise((r) => setTimeout(r, 150));
    expect(players(host).get(guest.sessionId).paused).toBe(true);
    guest.send("pause", false);
    await waitFor(() => players(host)?.get(guest.sessionId)?.paused === false);
    for (const r of [host, guest]) await r.leave();
  });

  it("applies numbered inputs, moves the hero and reports lastSeq", async () => {
    const room = await new Client(URL).create(GAME_ROOM, { name: "Runner" });
    await waitFor(() => me(room) !== undefined);
    const startZ: number = me(room).z;
    for (let seq = 1; seq <= 40; seq++) {
      room.send("input", { seq, input: { ...NO_INPUT, moveX: 0.7, moveZ: 0.7 } });
      await new Promise((r) => setTimeout(r, 16));
    }
    await waitFor(() => me(room)?.lastSeq === 40);
    expect(me(room).z).toBeGreaterThan(startZ + 1);
    await room.leave();
  });

  it("frees the seat on leave and gives the next player the lowest free slot", async () => {
    const a = await new Client(URL).create(GAME_ROOM, {});
    const b = await new Client(URL).joinById(a.roomId, {});
    await waitFor(() => players(a)?.size === 2);
    await a.leave();
    await waitFor(() => players(b)?.size === 1);
    const c = await new Client(URL).joinById(b.roomId, {});
    await waitFor(() => players(c)?.size === 2 && me(c) !== undefined);
    expect(me(c).slot).toBe(0);
    await b.leave();
    await c.leave();
  });

  it("keeps a dropped player's hero and lets them reconnect to the same seat", async () => {
    const host = await new Client(URL).create(GAME_ROOM, {});
    const guestClient = new Client(URL);
    const guest = await guestClient.joinById(host.roomId, {});
    const sessionId = guest.sessionId;
    const token = guest.reconnectionToken;
    await waitFor(() => players(host)?.size === 2);

    await guest.leave(false); // connection lost, not a real "leave"
    await waitFor(() => players(host)?.get(sessionId)?.connected === false);
    expect(players(host).size).toBe(2);

    const back = await guestClient.reconnect(token);
    expect(back.sessionId).toBe(sessionId);
    await waitFor(() => players(host)?.get(sessionId)?.connected === true);

    await back.leave();
    await host.leave();
  });
});
