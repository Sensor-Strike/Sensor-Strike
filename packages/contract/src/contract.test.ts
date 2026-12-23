import { describe, expect, it } from "vitest";
import {
  isAction,
  isGameEvent,
  isServerToPhoneMessage,
  isValidPlayerName,
  parsePhoneToServerMessage,
} from "./index.js";

describe("packages/contract validators", () => {
  it("accepts valid player names and rejects invalid ones", () => {
    expect(isValidPlayerName("Alice")).toBe(true);
    expect(isValidPlayerName("Player 1")).toBe(true);
    expect(isValidPlayerName("123456789012")).toBe(true);

    expect(isValidPlayerName("")).toBe(false);
    expect(isValidPlayerName("   ")).toBe(false);
    expect(isValidPlayerName("1234567890123")).toBe(false);
    expect(isValidPlayerName("Bob!")).toBe(false);
    expect(isValidPlayerName("<script>")).toBe(false);
  });

  it("validates phone join, calibrate, and sensor messages", () => {
    const join = parsePhoneToServerMessage({
      t: "join",
      v: 1,
      room: "ABCD",
      name: "Chef 1",
      fighter: "spatula",
      platform: "ios",
    });
    expect(join.ok).toBe(true);

    const calibrate = parsePhoneToServerMessage({ t: "calibrate", v: 1 });
    expect(calibrate.ok).toBe(true);

    const sensor = parsePhoneToServerMessage({
      t: "sensor",
      v: 1,
      seq: 42,
      samples: [[100, 0.1, -0.2, 0.3, 1, 2, 3, 10, -5]],
    });
    expect(sensor.ok).toBe(true);
  });

  it("returns bad_version and bad_name error codes", () => {
    const badVer = parsePhoneToServerMessage({
      t: "join",
      v: 2,
      room: "ABCD",
      name: "Alice",
      fighter: "mothra",
      platform: "android",
    });
    expect(badVer).toEqual({
      ok: false,
      code: "bad_version",
      reason: expect.any(String),
    });

    const badName = parsePhoneToServerMessage({
      t: "join",
      v: 1,
      room: "ABCD",
      name: "Bad$Name!",
      fighter: "gordon",
      platform: "android",
    });
    expect(badName).toEqual({
      ok: false,
      code: "bad_name",
      reason: expect.any(String),
    });
  });

  it("validates ServerToPhoneMessage, Action, and GameEvent", () => {
    expect(
      isServerToPhoneMessage({
        t: "joined",
        playerId: "p_1",
        color: "#ef4444",
        rejoinToken: "tok",
      }),
    ).toBe(true);
    expect(isServerToPhoneMessage({ t: "error", code: "room_full" })).toBe(true);
    expect(isServerToPhoneMessage({ t: "status", hp: 80, charge: 0.5 })).toBe(true);

    expect(isAction({ playerId: "p_1", type: "move", x: 0.5, y: -1 })).toBe(true);
    expect(isAction({ playerId: "p_1", type: "move", x: 1.5, y: 0 })).toBe(false);
    expect(
      isAction({
        playerId: "p_1",
        type: "swing",
        strength: 0.8,
        confidence: 0.9,
        t: 1234,
      }),
    ).toBe(true);
    expect(isAction({ playerId: "p_1", type: "shield", active: true })).toBe(true);

    expect(
      isGameEvent({
        t: 1000,
        matchId: "m1",
        type: "ko",
        victim: "p_2",
        by: "duck",
      }),
    ).toBe(true);
  });
});
