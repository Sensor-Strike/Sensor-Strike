/**
 * Single dedicated configuration file for all gameplay balance and arena constants.
 */
export const ENGINE_CONFIG = {
  tickRateHz: 60,
  fixedDtMs: 1000 / 60,
  maxPlayersPerRoom: 4,
  arenaWidth: 960,
  arenaHeight: 540,
  playerRadius: 22,
  moveSpeedPxPerSec: 280,
  startingHp: 100,
  startingCharge: 0,
  playerColors: ["#ef4444", "#3b82f6", "#22c55e", "#f59e0b"] as const,
} as const;
