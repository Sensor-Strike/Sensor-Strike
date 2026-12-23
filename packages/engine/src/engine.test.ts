import { describe, expect, it } from "vitest";
import { createArenaEngine, ENGINE_CONFIG } from "./index.js";

describe("packages/engine", () => {
  it("spawns players deterministically for the same seed", () => {
    const a = createArenaEngine(42);
    const b = createArenaEngine(42);

    const pA = a.addPlayer({ id: "p1", name: "Alice", fighter: "spatula", color: "#ef4444" });
    const pB = b.addPlayer({ id: "p1", name: "Alice", fighter: "spatula", color: "#ef4444" });

    expect(pA.x).toBe(pB.x);
    expect(pA.y).toBe(pB.y);
  });

  it("moves players at fixed 60 Hz and clamps to arena bounds", () => {
    const engine = createArenaEngine(123);
    const initial = engine.addPlayer({
      id: "p1",
      name: "KB1",
      fighter: "gordon",
      color: "#3b82f6",
    });

    engine.applyAction({ playerId: "p1", type: "move", x: 1, y: 0 });
    engine.step(ENGINE_CONFIG.fixedDtMs * 10);

    const afterMove = engine.getSnapshot().players[0];
    expect(afterMove.x).toBeGreaterThan(initial.x);
    expect(afterMove.y).toBe(initial.y);

    // Push hard into the right wall and verify clamping.
    engine.step(5000);
    const clamped = engine.getSnapshot().players[0];
    expect(clamped.x).toBe(ENGINE_CONFIG.arenaWidth - ENGINE_CONFIG.playerRadius);
  });
});
