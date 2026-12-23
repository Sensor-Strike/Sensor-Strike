import { existsSync, readFileSync, statSync } from "node:fs";
import https, { type Server as HttpsServer } from "node:https";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import { WebSocketServer, WebSocket } from "ws";
import {
  isAction,
  parsePhoneToServerMessage,
  type FighterId,
  type ServerToPhoneMessage,
} from "@phone-arena/contract";
import { ENGINE_CONFIG } from "@phone-arena/engine";
import { SocketRateLimiter } from "./rateLimit.js";
import { RoomManager } from "./rooms.js";

export interface PhoneArenaServerOptions {
  tlsCert: string | Buffer;
  tlsKey: string | Buffer;
  controllerDistDir: string;
  screenDistDir: string;
}

export interface PhoneArenaServer {
  httpsServer: HttpsServer;
  rooms: RoomManager;
  listen(port: number, host?: string): Promise<number>;
  close(): Promise<void>;
}

const MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

interface PhoneSocketSession {
  roomCode: string | null;
  playerId: string | null;
}

interface ScreenSocketSession {
  roomCode: string | null;
}

function sendJson(ws: WebSocket, payload: unknown): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function sendPhoneMessage(ws: WebSocket, msg: ServerToPhoneMessage): void {
  sendJson(ws, msg);
}

function serveStaticFile(
  baseDir: string,
  relPath: string,
  res: ServerResponse,
  missingMessage: string,
): void {
  if (!existsSync(baseDir)) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end(missingMessage);
    return;
  }

  const normalized = path.posix.normalize(relPath).replace(/^(\.\.(\/|\\|$))+/, "");
  const cleanRel = normalized === "/" || normalized === "." ? "index.html" : normalized.replace(/^\/+/, "");
  let targetPath = path.resolve(baseDir, cleanRel);

  const resolvedBase = path.resolve(baseDir);
  if (!targetPath.startsWith(resolvedBase)) {
    res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Forbidden");
    return;
  }

  if (!existsSync(targetPath) || statSync(targetPath).isDirectory()) {
    targetPath = path.join(resolvedBase, "index.html");
  }

  if (!existsSync(targetPath)) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end(missingMessage);
    return;
  }

  const ext = path.extname(targetPath).toLowerCase();
  const contentType = MIME_TYPES[ext] ?? "application/octet-stream";
  res.writeHead(200, { "Content-Type": contentType });
  res.end(readFileSync(targetPath));
}

export function createPhoneArenaServer(
  options: PhoneArenaServerOptions,
): PhoneArenaServer {
  const rooms = new RoomManager();
  const rateLimiter = new SocketRateLimiter();

  const phoneWss = new WebSocketServer({ noServer: true, maxPayload: 32 * 1024 });
  const screenWss = new WebSocketServer({ noServer: true, maxPayload: 32 * 1024 });

  const phoneSessions = new WeakMap<WebSocket, PhoneSocketSession>();
  const screenSessions = new WeakMap<WebSocket, ScreenSocketSession>();

  const httpsServer = https.createServer(
    {
      cert: options.tlsCert,
      key: options.tlsKey,
    },
    (req: IncomingMessage, res: ServerResponse) => {
      const url = new URL(req.url ?? "/", "https://localhost");

      if (url.pathname === "/healthz") {
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ ok: true }));
        return;
      }

      if (url.pathname === "/controller" || url.pathname.startsWith("/controller/")) {
        const subPath = url.pathname.slice("/controller".length) || "/";
        serveStaticFile(
          options.controllerDistDir,
          subPath,
          res,
          "Controller bundle not found. Developer B builds apps/controller/dist.",
        );
        return;
      }

      serveStaticFile(
        options.screenDistDir,
        url.pathname,
        res,
        "Screen bundle not found. Run npm run build --workspace=@phone-arena/screen.",
      );
    },
  );

  httpsServer.on("upgrade", (req, socket, head) => {
    const url = new URL(req.url ?? "/", "https://localhost");
    if (url.pathname === "/ws") {
      phoneWss.handleUpgrade(req, socket, head, (ws) => {
        phoneWss.emit("connection", ws, req);
      });
      return;
    }

    if (url.pathname === "/screen-ws") {
      screenWss.handleUpgrade(req, socket, head, (ws) => {
        screenWss.emit("connection", ws, req);
      });
      return;
    }

    socket.destroy();
  });

  phoneWss.on("connection", (ws) => {
    phoneSessions.set(ws, { roomCode: null, playerId: null });

    ws.on("message", (data) => {
      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(data.toString());
      } catch {
        return;
      }

      const kind =
        typeof parsedJson === "object" &&
        parsedJson !== null &&
        (parsedJson as { t?: unknown }).t === "sensor"
          ? "sensor"
          : "control";

      if (!rateLimiter.allow(ws, kind)) {
        return;
      }

      const validated = parsePhoneToServerMessage(parsedJson);
      if (!validated.ok) {
        if (
          validated.code === "bad_version" ||
          validated.code === "bad_name" ||
          validated.code === "no_room" ||
          validated.code === "room_full"
        ) {
          sendPhoneMessage(ws, { t: "error", code: validated.code });
        }
        return;
      }

      const msg = validated.value;
      const session = phoneSessions.get(ws)!;

      if (msg.t === "join") {
        const result = rooms.joinPhone(msg);
        if (!result.ok) {
          sendPhoneMessage(ws, { t: "error", code: result.code });
          return;
        }
        session.roomCode = result.room.code;
        session.playerId = result.joined.playerId;
        sendPhoneMessage(ws, result.joined);
        return;
      }

      if (!session.roomCode || !session.playerId) {
        return;
      }

      const room = rooms.getRoom(session.roomCode);
      if (!room) {
        sendPhoneMessage(ws, { t: "error", code: "no_room" });
        return;
      }

      if (msg.t === "calibrate") {
        room.inputPipeline.calibrate(session.playerId);
        return;
      }

      if (msg.t === "sensor") {
        room.inputPipeline.push(session.playerId, msg);
      }
    });
  });

  screenWss.on("connection", (ws) => {
    screenSessions.set(ws, { roomCode: null });

    ws.on("message", async (data) => {
      let msg: Record<string, unknown>;
      try {
        const raw = JSON.parse(data.toString());
        if (typeof raw !== "object" || raw === null) return;
        msg = raw as Record<string, unknown>;
      } catch {
        return;
      }

      const session = screenSessions.get(ws)!;

      switch (msg.t) {
        case "create_room": {
          const room = await rooms.createRoom();
          session.roomCode = room.code;
          sendJson(ws, { t: "room_created", room: room.code });
          const state = rooms.getRoomState(room.code);
          if (state) {
            sendJson(ws, { t: "room_state", ...state });
          }
          break;
        }

        case "watch_room": {
          if (typeof msg.room !== "string") return;
          const state = rooms.getRoomState(msg.room);
          if (!state) {
            sendJson(ws, { t: "error", code: "no_room" });
            return;
          }
          session.roomCode = msg.room;
          sendJson(ws, { t: "room_state", ...state });
          break;
        }

        case "join_local": {
          if (
            typeof msg.room !== "string" ||
            typeof msg.name !== "string" ||
            (msg.fighter !== "spatula" &&
              msg.fighter !== "mothra" &&
              msg.fighter !== "gordon")
          ) {
            return;
          }
          const result = rooms.joinLocal(msg.room, msg.name, msg.fighter as FighterId);
          if (!result.ok) {
            sendJson(ws, { t: "error", code: result.code });
            return;
          }
          sendJson(ws, {
            t: "local_joined",
            playerId: result.player.id,
            color: result.player.color,
            name: result.player.name,
          });
          break;
        }

        case "leave_local": {
          if (typeof msg.room === "string" && typeof msg.playerId === "string") {
            rooms.removePlayer(msg.room, msg.playerId);
          }
          break;
        }

        case "action": {
          if (typeof msg.room !== "string" || !isAction(msg.action)) {
            return;
          }
          const room = rooms.getRoom(msg.room);
          if (!room) return;
          room.engine.applyAction(msg.action);
          break;
        }
      }
    });
  });

  const engineTimer = setInterval(() => {
    for (const room of rooms.listRooms()) {
      room.engine.step(ENGINE_CONFIG.fixedDtMs);
    }
  }, ENGINE_CONFIG.fixedDtMs);

  const screenBroadcastTimer = setInterval(() => {
    for (const ws of screenWss.clients) {
      const session = screenSessions.get(ws);
      if (!session?.roomCode) continue;
      const state = rooms.getRoomState(session.roomCode);
      if (state) {
        sendJson(ws, { t: "room_state", ...state });
      }
    }
  }, 1000 / 30);

  const phoneStatusTimer = setInterval(() => {
    for (const ws of phoneWss.clients) {
      const session = phoneSessions.get(ws);
      if (!session?.roomCode || !session.playerId) continue;
      const room = rooms.getRoom(session.roomCode);
      if (!room) continue;
      const snap = room.engine.getSnapshot();
      const player = snap.players.find((p) => p.id === session.playerId);
      if (player) {
        sendPhoneMessage(ws, {
          t: "status",
          hp: player.hp,
          charge: player.charge,
        });
      }
    }
  }, 100);

  return {
    httpsServer,
    rooms,
    listen(port: number, host: string = "0.0.0.0"): Promise<number> {
      return new Promise((resolve, reject) => {
        httpsServer.once("error", reject);
        httpsServer.listen(port, host, () => {
          httpsServer.off("error", reject);
          const addr = httpsServer.address();
          resolve(typeof addr === "object" && addr ? addr.port : port);
        });
      });
    },
    async close(): Promise<void> {
      clearInterval(engineTimer);
      clearInterval(screenBroadcastTimer);
      clearInterval(phoneStatusTimer);

      for (const client of phoneWss.clients) client.terminate();
      for (const client of screenWss.clients) client.terminate();

      await new Promise<void>((resolve) => phoneWss.close(() => resolve()));
      await new Promise<void>((resolve) => screenWss.close(() => resolve()));
      await new Promise<void>((resolve) => httpsServer.close(() => resolve()));
    },
  };
}
