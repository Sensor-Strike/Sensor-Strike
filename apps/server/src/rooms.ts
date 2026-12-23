import { randomInt, randomUUID } from "node:crypto";
import {
  isValidPlayerName,
  type Action,
  type FighterId,
  type InputPipeline,
  type JoinMessage,
  type JoinedMessage,
  type ServerErrorCode,
} from "@phone-arena/contract";
import {
  createArenaEngine,
  ENGINE_CONFIG,
  type ArenaEngine,
  type ArenaSnapshot,
} from "@phone-arena/engine";
import { createInputPipeline } from "@phone-arena/input";

export interface RoomPlayerMeta {
  id: string;
  name: string;
  fighter: FighterId;
  color: string;
  source: "phone" | "keyboard";
  rejoinToken: string;
}

export interface Room {
  code: string;
  engine: ArenaEngine;
  players: Map<string, RoomPlayerMeta>;
  rejoinIndex: Map<string, string>;
  inputPipeline: InputPipeline;
}

export type JoinRoomResult =
  | { ok: true; joined: JoinedMessage; room: Room }
  | { ok: false; code: ServerErrorCode };

const ROOM_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ";

export class RoomManager {
  private readonly rooms = new Map<string, Room>();

  async createRoom(preferredCode?: string): Promise<Room> {
    const code = preferredCode ?? this.generateRoomCode();
    const existing = this.rooms.get(code);
    if (existing) {
      return existing;
    }

    const seed = Array.from(code).reduce((acc, ch) => acc * 31 + ch.charCodeAt(0), 7);
    const engine = createArenaEngine(seed);
    const inputPipeline = await createInputPipeline({
      mode: "threshold",
      onAction: (action: Action) => {
        engine.applyAction(action);
      },
    });

    const room: Room = {
      code,
      engine,
      players: new Map(),
      rejoinIndex: new Map(),
      inputPipeline,
    };
    this.rooms.set(code, room);
    return room;
  }

  getRoom(code: string): Room | undefined {
    return this.rooms.get(code);
  }

  listRooms(): Room[] {
    return Array.from(this.rooms.values());
  }

  joinPhone(msg: JoinMessage): JoinRoomResult {
    const room = this.rooms.get(msg.room);
    if (!room) {
      return { ok: false, code: "no_room" };
    }

    if (!isValidPlayerName(msg.name)) {
      return { ok: false, code: "bad_name" };
    }

    if (msg.rejoinToken) {
      const existingPlayerId = room.rejoinIndex.get(msg.rejoinToken);
      if (existingPlayerId) {
        const meta = room.players.get(existingPlayerId);
        if (meta) {
          meta.name = msg.name;
          meta.fighter = msg.fighter;
          room.engine.addPlayer({
            id: meta.id,
            name: meta.name,
            fighter: meta.fighter,
            color: meta.color,
          });
          return {
            ok: true,
            room,
            joined: {
              t: "joined",
              playerId: meta.id,
              color: meta.color,
              rejoinToken: meta.rejoinToken,
            },
          };
        }
      }
    }

    if (room.players.size >= ENGINE_CONFIG.maxPlayersPerRoom) {
      return { ok: false, code: "room_full" };
    }

    const playerId = `p_${randomUUID().slice(0, 8)}`;
    const rejoinToken = randomUUID();
    const color = this.pickColor(room);

    const meta: RoomPlayerMeta = {
      id: playerId,
      name: msg.name,
      fighter: msg.fighter,
      color,
      source: "phone",
      rejoinToken,
    };

    room.players.set(playerId, meta);
    room.rejoinIndex.set(rejoinToken, playerId);
    room.engine.addPlayer({
      id: playerId,
      name: msg.name,
      fighter: msg.fighter,
      color,
    });

    return {
      ok: true,
      room,
      joined: {
        t: "joined",
        playerId,
        color,
        rejoinToken,
      },
    };
  }

  joinLocal(
    roomCode: string,
    name: string,
    fighter: FighterId,
  ): { ok: true; player: RoomPlayerMeta; room: Room } | { ok: false; code: ServerErrorCode } {
    const room = this.rooms.get(roomCode);
    if (!room) {
      return { ok: false, code: "no_room" };
    }
    if (!isValidPlayerName(name)) {
      return { ok: false, code: "bad_name" };
    }
    if (room.players.size >= ENGINE_CONFIG.maxPlayersPerRoom) {
      return { ok: false, code: "room_full" };
    }

    const playerId = `kb_${randomUUID().slice(0, 8)}`;
    const rejoinToken = randomUUID();
    const color = this.pickColor(room);

    const player: RoomPlayerMeta = {
      id: playerId,
      name,
      fighter,
      color,
      source: "keyboard",
      rejoinToken,
    };

    room.players.set(playerId, player);
    room.engine.addPlayer({
      id: playerId,
      name,
      fighter,
      color,
    });

    return { ok: true, player, room };
  }

  removePlayer(roomCode: string, playerId: string): void {
    const room = this.rooms.get(roomCode);
    if (!room) return;
    const meta = room.players.get(playerId);
    if (meta) {
      room.rejoinIndex.delete(meta.rejoinToken);
      room.players.delete(playerId);
    }
    room.inputPipeline.remove(playerId);
    room.engine.removePlayer(playerId);
  }

  getRoomState(roomCode: string): {
    room: string;
    snapshot: ArenaSnapshot;
    players: Array<Pick<RoomPlayerMeta, "id" | "name" | "fighter" | "color" | "source">>;
  } | null {
    const room = this.rooms.get(roomCode);
    if (!room) return null;
    return {
      room: room.code,
      snapshot: room.engine.getSnapshot(),
      players: Array.from(room.players.values(), (p) => ({
        id: p.id,
        name: p.name,
        fighter: p.fighter,
        color: p.color,
        source: p.source,
      })),
    };
  }

  private pickColor(room: Room): string {
    const used = new Set(Array.from(room.players.values(), (p) => p.color));
    for (const color of ENGINE_CONFIG.playerColors) {
      if (!used.has(color)) {
        return color;
      }
    }
    return ENGINE_CONFIG.playerColors[room.players.size % ENGINE_CONFIG.playerColors.length];
  }

  private generateRoomCode(): string {
    for (let attempt = 0; attempt < 1000; attempt += 1) {
      let code = "";
      for (let i = 0; i < 4; i += 1) {
        code += ROOM_ALPHABET[randomInt(0, ROOM_ALPHABET.length)];
      }
      if (!this.rooms.has(code)) {
        return code;
      }
    }
    throw new Error("Unable to allocate unique room code");
  }
}
