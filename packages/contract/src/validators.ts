import {
  CONTRACT_VERSION,
  type Action,
  type FighterId,
  type GameEvent,
  type PhoneToServerMessage,
  type Platform,
  type SensorSample,
  type ServerErrorCode,
  type ServerToPhoneMessage,
} from "./types.js";

const FIGHTERS: ReadonlySet<string> = new Set<FighterId>(["spatula", "mothra", "gordon"]);
const PLATFORMS: ReadonlySet<string> = new Set<Platform>(["ios", "android"]);
const ERROR_CODES: ReadonlySet<string> = new Set<ServerErrorCode>([
  "no_room",
  "room_full",
  "bad_version",
  "bad_name",
]);
const FEEDBACK_KINDS: ReadonlySet<string> = new Set(["hit", "special_ready", "bomb", "ko"]);

const PLAYER_NAME_RE = /^[A-Za-z0-9 ]{1,12}$/;
const ROOM_CODE_RE = /^[A-Z]{4}$/;
const MAX_SAMPLES_PER_BATCH = 64;

export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; code: ServerErrorCode | "invalid_payload"; reason: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isInUnitRange(value: unknown, min: number, max: number): value is number {
  return isFiniteNumber(value) && value >= min && value <= max;
}

export function isValidPlayerName(name: unknown): name is string {
  return typeof name === "string" && PLAYER_NAME_RE.test(name) && name.trim().length > 0;
}

export function isValidRoomCode(room: unknown): room is string {
  return typeof room === "string" && ROOM_CODE_RE.test(room);
}

export function isValidSensorSample(sample: unknown): sample is SensorSample {
  if (!Array.isArray(sample) || sample.length !== 9) {
    return false;
  }
  return sample.every((n) => isFiniteNumber(n));
}

export function parsePhoneToServerMessage(
  raw: unknown,
): ValidationResult<PhoneToServerMessage> {
  if (!isRecord(raw)) {
    return { ok: false, code: "invalid_payload", reason: "Message must be an object" };
  }

  if (typeof raw.t !== "string") {
    return { ok: false, code: "invalid_payload", reason: "Missing message type 't'" };
  }

  if (raw.v !== CONTRACT_VERSION) {
    return { ok: false, code: "bad_version", reason: "Unsupported contract version" };
  }

  switch (raw.t) {
    case "join": {
      if (!isValidRoomCode(raw.room)) {
        return { ok: false, code: "no_room", reason: "Invalid room code format" };
      }
      if (!isValidPlayerName(raw.name)) {
        return {
          ok: false,
          code: "bad_name",
          reason: "Name must be 1-12 letters, digits, or spaces",
        };
      }
      if (typeof raw.fighter !== "string" || !FIGHTERS.has(raw.fighter)) {
        return { ok: false, code: "invalid_payload", reason: "Invalid fighter" };
      }
      if (typeof raw.platform !== "string" || !PLATFORMS.has(raw.platform)) {
        return { ok: false, code: "invalid_payload", reason: "Invalid platform" };
      }
      if (
        raw.rejoinToken !== undefined &&
        (typeof raw.rejoinToken !== "string" || raw.rejoinToken.length === 0)
      ) {
        return { ok: false, code: "invalid_payload", reason: "Invalid rejoinToken" };
      }

      return {
        ok: true,
        value: {
          t: "join",
          v: CONTRACT_VERSION,
          room: raw.room,
          name: raw.name,
          fighter: raw.fighter as FighterId,
          platform: raw.platform as Platform,
          ...(raw.rejoinToken !== undefined ? { rejoinToken: raw.rejoinToken } : {}),
        },
      };
    }

    case "calibrate": {
      return {
        ok: true,
        value: {
          t: "calibrate",
          v: CONTRACT_VERSION,
        },
      };
    }

    case "sensor": {
      if (!isFiniteNumber(raw.seq) || !Number.isInteger(raw.seq) || raw.seq < 0) {
        return { ok: false, code: "invalid_payload", reason: "Invalid seq" };
      }
      if (
        !Array.isArray(raw.samples) ||
        raw.samples.length === 0 ||
        raw.samples.length > MAX_SAMPLES_PER_BATCH
      ) {
        return { ok: false, code: "invalid_payload", reason: "Invalid samples batch size" };
      }
      for (const sample of raw.samples) {
        if (!isValidSensorSample(sample)) {
          return { ok: false, code: "invalid_payload", reason: "Invalid sensor sample" };
        }
      }
      return {
        ok: true,
        value: {
          t: "sensor",
          v: CONTRACT_VERSION,
          seq: raw.seq,
          samples: raw.samples as SensorSample[],
        },
      };
    }

    default:
      return { ok: false, code: "invalid_payload", reason: `Unknown message type: ${raw.t}` };
  }
}

export function isServerToPhoneMessage(raw: unknown): raw is ServerToPhoneMessage {
  if (!isRecord(raw) || typeof raw.t !== "string") {
    return false;
  }

  switch (raw.t) {
    case "joined":
      return (
        typeof raw.playerId === "string" &&
        raw.playerId.length > 0 &&
        typeof raw.color === "string" &&
        raw.color.length > 0 &&
        typeof raw.rejoinToken === "string" &&
        raw.rejoinToken.length > 0
      );
    case "error":
      return typeof raw.code === "string" && ERROR_CODES.has(raw.code);
    case "feedback":
      return typeof raw.kind === "string" && FEEDBACK_KINDS.has(raw.kind);
    case "status":
      return isInUnitRange(raw.hp, 0, 100) && isInUnitRange(raw.charge, 0, 1);
    default:
      return false;
  }
}

export function isAction(raw: unknown): raw is Action {
  if (!isRecord(raw) || typeof raw.playerId !== "string" || raw.playerId.length === 0) {
    return false;
  }

  switch (raw.type) {
    case "move":
      return isInUnitRange(raw.x, -1, 1) && isInUnitRange(raw.y, -1, 1);
    case "swing":
    case "thrust":
    case "shake":
      return (
        isInUnitRange(raw.strength, 0, 1) &&
        isInUnitRange(raw.confidence, 0, 1) &&
        isFiniteNumber(raw.t)
      );
    case "shield":
      return typeof raw.active === "boolean";
    default:
      return false;
  }
}

export function isGameEvent(raw: unknown): raw is GameEvent {
  if (
    !isRecord(raw) ||
    !isFiniteNumber(raw.t) ||
    typeof raw.matchId !== "string" ||
    raw.matchId.length === 0 ||
    typeof raw.type !== "string"
  ) {
    return false;
  }

  switch (raw.type) {
    case "match_start":
      return (
        typeof raw.mode === "string" &&
        Array.isArray(raw.players) &&
        raw.players.every(
          (p) =>
            isRecord(p) &&
            typeof p.id === "string" &&
            typeof p.name === "string" &&
            typeof p.fighter === "string" &&
            FIGHTERS.has(p.fighter),
        )
      );
    case "hit":
      return (
        typeof raw.attacker === "string" &&
        typeof raw.victim === "string" &&
        isFiniteNumber(raw.damage) &&
        typeof raw.move === "string" &&
        isFiniteNumber(raw.hpLeft)
      );
    case "ko":
      return typeof raw.victim === "string" && typeof raw.by === "string";
    case "special":
      return typeof raw.player === "string";
    case "powerup":
      return typeof raw.player === "string" && typeof raw.item === "string";
    case "duck_stomp":
      return (
        Array.isArray(raw.victims) &&
        raw.victims.every((v) => typeof v === "string")
      );
    case "bomb_pass":
      return typeof raw.from === "string" && typeof raw.to === "string";
    case "match_end":
      return raw.winner === null || typeof raw.winner === "string";
    default:
      return false;
  }
}
