import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { WebSocket } from "ws";
import selfsigned from "selfsigned";
import { createPhoneArenaServer, type PhoneArenaServer } from "./server.js";
import { SocketRateLimiter } from "./rateLimit.js";

function waitForMessage(ws: WebSocket): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const onMessage = (data: WebSocket.RawData) => {
      cleanup();
      resolve(JSON.parse(data.toString()) as Record<string, unknown>);
    };
    const onError = (err: Error) => {
      cleanup();
      reject(err);
    };
    const cleanup = () => {
      ws.off("message", onMessage);
      ws.off("error", onError);
    };
    ws.on("message", onMessage);
    ws.on("error", onError);
  });
}

function waitForMessageMatching(
  ws: WebSocket,
  predicate: (msg: Record<string, unknown>) => boolean,
  timeoutMs: number = 3000,
): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error("Timed out waiting for matching WebSocket message"));
    }, timeoutMs);

    const onMessage = (data: WebSocket.RawData) => {
      const parsed = JSON.parse(data.toString()) as Record<string, unknown>;
      if (predicate(parsed)) {
        cleanup();
        resolve(parsed);
      }
    };
    const onError = (err: Error) => {
      cleanup();
      reject(err);
    };
    const cleanup = () => {
      clearTimeout(timer);
      ws.off("message", onMessage);
      ws.off("error", onError);
    };

    ws.on("message", onMessage);
    ws.on("error", onError);
  });
}

function connectWs(url: string): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url, { rejectUnauthorized: false });
    ws.once("open", () => resolve(ws));
    ws.once("error", reject);
  });
}

describe("apps/server", () => {
  let server: PhoneArenaServer;
  let port: number;

  beforeAll(async () => {
    const pems = await selfsigned.generate([{ name: "commonName", value: "localhost" }]);
    server = createPhoneArenaServer({
      tlsCert: pems.cert,
      tlsKey: pems.private,
      controllerDistDir: path.resolve("apps/controller/dist"),
      screenDistDir: path.resolve("apps/screen/dist"),
    });
    port = await server.listen(0, "127.0.0.1");
  });

  afterAll(async () => {
    await server.close();
  });

  it("enforces per-socket rate limits", () => {
    const limiter = new SocketRateLimiter({
      windowMs: 1000,
      maxSensorPerWindow: 2,
      maxControlPerWindow: 1,
    });
    const fakeSocket = {};

    expect(limiter.allow(fakeSocket, "control", 100)).toBe(true);
    expect(limiter.allow(fakeSocket, "control", 200)).toBe(false);
    expect(limiter.allow(fakeSocket, "sensor", 200)).toBe(true);
    expect(limiter.allow(fakeSocket, "sensor", 300)).toBe(true);
    expect(limiter.allow(fakeSocket, "sensor", 400)).toBe(false);
    expect(limiter.allow(fakeSocket, "sensor", 1200)).toBe(true);
  });

  it("rejects bad_version, bad_name, no_room, and room_full over /ws", async () => {
    const room = await server.rooms.createRoom("TEST");
    const ws = await connectWs(`wss://127.0.0.1:${port}/ws`);

    ws.send(
      JSON.stringify({
        t: "join",
        v: 99,
        room: room.code,
        name: "Alice",
        fighter: "spatula",
        platform: "ios",
      }),
    );
    expect(await waitForMessage(ws)).toEqual({ t: "error", code: "bad_version" });

    ws.send(
      JSON.stringify({
        t: "join",
        v: 1,
        room: room.code,
        name: "Bad<Name>!",
        fighter: "spatula",
        platform: "ios",
      }),
    );
    expect(await waitForMessage(ws)).toEqual({ t: "error", code: "bad_name" });

    ws.send(
      JSON.stringify({
        t: "join",
        v: 1,
        room: "ZZZZ",
        name: "Alice",
        fighter: "spatula",
        platform: "ios",
      }),
    );
    expect(await waitForMessage(ws)).toEqual({ t: "error", code: "no_room" });

    ws.close();
  });

  it("supports 2 keyboard players + 1 phone WS client moving dots and rejoining", async () => {
    const screenWs = await connectWs(`wss://127.0.0.1:${port}/screen-ws`);
    screenWs.send(JSON.stringify({ t: "create_room" }));
    const created = await waitForMessageMatching(
      screenWs,
      (m) => m.t === "room_created",
    );
    const roomCode = created.room as string;

    // Two keyboard players join the same room
    screenWs.send(
      JSON.stringify({ t: "join_local", room: roomCode, name: "KB1", fighter: "spatula" }),
    );
    const kb1Joined = await waitForMessageMatching(
      screenWs,
      (m) => m.t === "local_joined" && m.name === "KB1",
    );
    const kb1Id = kb1Joined.playerId as string;

    screenWs.send(
      JSON.stringify({ t: "join_local", room: roomCode, name: "KB2", fighter: "gordon" }),
    );
    const kb2Joined = await waitForMessageMatching(
      screenWs,
      (m) => m.t === "local_joined" && m.name === "KB2",
    );
    const kb2Id = kb2Joined.playerId as string;

    // One phone WS client joins the same room
    const phoneWs = await connectWs(`wss://127.0.0.1:${port}/ws`);
    phoneWs.send(
      JSON.stringify({
        t: "join",
        v: 1,
        room: roomCode,
        name: "Phone1",
        fighter: "mothra",
        platform: "android",
      }),
    );
    const joined = await waitForMessageMatching(phoneWs, (m) => m.t === "joined");
    const phoneId = joined.playerId as string;
    const rejoinToken = joined.rejoinToken as string;
    expect(phoneId).toBeTruthy();
    expect(rejoinToken).toBeTruthy();

    // Capture initial positions
    const initialState = await waitForMessageMatching(
      screenWs,
      (m) =>
        m.t === "room_state" &&
        ((m.snapshot as { players: unknown[] })?.players?.length ?? 0) === 3,
    );
    const initialPlayers = (
      initialState.snapshot as {
        players: Array<{ id: string; x: number; y: number }>;
      }
    ).players;
    const pKb1Start = initialPlayers.find((p) => p.id === kb1Id)!;
    const pKb2Start = initialPlayers.find((p) => p.id === kb2Id)!;
    const pPhoneStart = initialPlayers.find((p) => p.id === phoneId)!;

    // Move keyboard players via contract Action messages
    screenWs.send(
      JSON.stringify({
        t: "action",
        room: roomCode,
        action: { playerId: kb1Id, type: "move", x: 1, y: 0 },
      }),
    );
    screenWs.send(
      JSON.stringify({
        t: "action",
        room: roomCode,
        action: { playerId: kb2Id, type: "move", x: -1, y: 0 },
      }),
    );

    // Move phone player via calibrate + tilted sensor batch
    phoneWs.send(JSON.stringify({ t: "calibrate", v: 1 }));
    phoneWs.send(
      JSON.stringify({
        t: "sensor",
        v: 1,
        seq: 1,
        samples: [[100, 0, 0, 0, 0, 0, 0, 0, 0]],
      }),
    );
    phoneWs.send(
      JSON.stringify({
        t: "sensor",
        v: 1,
        seq: 2,
        samples: [[140, 0, 0, 0, 0, 0, 0, 20, 25]],
      }),
    );

    const movedState = await waitForMessageMatching(screenWs, (m) => {
      if (m.t !== "room_state") return false;
      const players = (
        m.snapshot as { players: Array<{ id: string; x: number; y: number }> }
      ).players;
      const a = players.find((p) => p.id === kb1Id);
      const b = players.find((p) => p.id === kb2Id);
      const c = players.find((p) => p.id === phoneId);
      return Boolean(
        a &&
          b &&
          c &&
          a.x > pKb1Start.x &&
          b.x < pKb2Start.x &&
          (c.x !== pPhoneStart.x || c.y !== pPhoneStart.y),
      );
    });
    expect(movedState.t).toBe("room_state");

    // Rejoin with rejoinToken returns the same playerId
    phoneWs.close();
    const phoneWs2 = await connectWs(`wss://127.0.0.1:${port}/ws`);
    phoneWs2.send(
      JSON.stringify({
        t: "join",
        v: 1,
        room: roomCode,
        name: "Phone1",
        fighter: "mothra",
        platform: "android",
        rejoinToken,
      }),
    );
    const rejoined = await waitForMessageMatching(phoneWs2, (m) => m.t === "joined");
    expect(rejoined.playerId).toBe(phoneId);

    // Fill 4th slot and verify 5th player gets room_full
    const phoneWs3 = await connectWs(`wss://127.0.0.1:${port}/ws`);
    phoneWs3.send(
      JSON.stringify({
        t: "join",
        v: 1,
        room: roomCode,
        name: "Phone2",
        fighter: "spatula",
        platform: "ios",
      }),
    );
    await waitForMessageMatching(phoneWs3, (m) => m.t === "joined");

    const phoneWs4 = await connectWs(`wss://127.0.0.1:${port}/ws`);
    phoneWs4.send(
      JSON.stringify({
        t: "join",
        v: 1,
        room: roomCode,
        name: "Phone3",
        fighter: "gordon",
        platform: "ios",
      }),
    );
    expect(await waitForMessage(phoneWs4)).toEqual({ t: "error", code: "room_full" });

    phoneWs2.close();
    phoneWs3.close();
    phoneWs4.close();
    screenWs.close();
  });
});
