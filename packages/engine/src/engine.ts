import type { Action, FighterId } from "@phone-arena/contract";
import { ENGINE_CONFIG } from "./config.js";
import { createSeededRng } from "./rng.js";

export interface AddPlayerInput {
  id: string;
  name: string;
  fighter: FighterId;
  color: string;
}

export interface PlayerSnapshot {
  id: string;
  name: string;
  fighter: FighterId;
  color: string;
  x: number;
  y: number;
  hp: number;
  charge: number;
  shieldActive: boolean;
}

export interface ArenaSnapshot {
  tick: number;
  arenaWidth: number;
  arenaHeight: number;
  players: PlayerSnapshot[];
}

interface InternalPlayer extends PlayerSnapshot {
  inputX: number;
  inputY: number;
}

export interface ArenaEngine {
  addPlayer(player: AddPlayerInput): PlayerSnapshot;
  removePlayer(playerId: string): void;
  applyAction(action: Action): void;
  step(dtMs?: number): void;
  getSnapshot(): ArenaSnapshot;
}

function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

export function createArenaEngine(seed: number = 1337): ArenaEngine {
  const rng = createSeededRng(seed);
  const players = new Map<string, InternalPlayer>();
  let tick = 0;
  let accumulatorMs = 0;

  function spawnPosition(): { x: number; y: number } {
    const margin = ENGINE_CONFIG.playerRadius * 3;
    return {
      x: Math.round(rng.range(margin, ENGINE_CONFIG.arenaWidth - margin)),
      y: Math.round(rng.range(margin, ENGINE_CONFIG.arenaHeight - margin)),
    };
  }

  function stepFixed(): void {
    tick += 1;
    const dtSec = ENGINE_CONFIG.fixedDtMs / 1000;
    const minX = ENGINE_CONFIG.playerRadius;
    const maxX = ENGINE_CONFIG.arenaWidth - ENGINE_CONFIG.playerRadius;
    const minY = ENGINE_CONFIG.playerRadius;
    const maxY = ENGINE_CONFIG.arenaHeight - ENGINE_CONFIG.playerRadius;

    for (const player of players.values()) {
      const mag = Math.hypot(player.inputX, player.inputY);
      const normX = mag > 1 ? player.inputX / mag : player.inputX;
      const normY = mag > 1 ? player.inputY / mag : player.inputY;

      player.x = clamp(
        player.x + normX * ENGINE_CONFIG.moveSpeedPxPerSec * dtSec,
        minX,
        maxX,
      );
      player.y = clamp(
        player.y + normY * ENGINE_CONFIG.moveSpeedPxPerSec * dtSec,
        minY,
        maxY,
      );
    }
  }

  function toSnapshot(p: InternalPlayer): PlayerSnapshot {
    return {
      id: p.id,
      name: p.name,
      fighter: p.fighter,
      color: p.color,
      x: p.x,
      y: p.y,
      hp: p.hp,
      charge: p.charge,
      shieldActive: p.shieldActive,
    };
  }

  return {
    addPlayer(input: AddPlayerInput): PlayerSnapshot {
      const existing = players.get(input.id);
      if (existing) {
        existing.name = input.name;
        existing.fighter = input.fighter;
        existing.color = input.color;
        return toSnapshot(existing);
      }

      const pos = spawnPosition();
      const created: InternalPlayer = {
        id: input.id,
        name: input.name,
        fighter: input.fighter,
        color: input.color,
        x: pos.x,
        y: pos.y,
        hp: ENGINE_CONFIG.startingHp,
        charge: ENGINE_CONFIG.startingCharge,
        shieldActive: false,
        inputX: 0,
        inputY: 0,
      };
      players.set(input.id, created);
      return toSnapshot(created);
    },

    removePlayer(playerId: string): void {
      players.delete(playerId);
    },

    applyAction(action: Action): void {
      const player = players.get(action.playerId);
      if (!player) {
        return;
      }

      switch (action.type) {
        case "move":
          player.inputX = clamp(action.x, -1, 1);
          player.inputY = clamp(action.y, -1, 1);
          break;
        case "shield":
          player.shieldActive = action.active;
          break;
        case "swing":
        case "thrust":
        case "shake":
          // Combat moves are wired in M2.
          break;
      }
    },

    step(dtMs: number = ENGINE_CONFIG.fixedDtMs): void {
      if (!Number.isFinite(dtMs) || dtMs <= 0) {
        return;
      }
      accumulatorMs += dtMs;
      while (accumulatorMs >= ENGINE_CONFIG.fixedDtMs) {
        stepFixed();
        accumulatorMs -= ENGINE_CONFIG.fixedDtMs;
      }
    },

    getSnapshot(): ArenaSnapshot {
      return {
        tick,
        arenaWidth: ENGINE_CONFIG.arenaWidth,
        arenaHeight: ENGINE_CONFIG.arenaHeight,
        players: Array.from(players.values(), toSnapshot),
      };
    },
  };
}
