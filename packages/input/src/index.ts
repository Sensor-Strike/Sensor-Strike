import type {
  CreateInputPipeline,
  InputPipeline,
  SensorMessage,
} from "@phone-arena/contract";

interface PlayerCalibration {
  betaOffset: number;
  gammaOffset: number;
  pendingCalibrate: boolean;
}

const MAX_TILT_DEG = 35;

function clampUnit(value: number): number {
  if (value > 1) return 1;
  if (value < -1) return -1;
  return value;
}

/**
 * M1 stub implementation of createInputPipeline.
 * Developer B replaces this with the real gesture + ML/threshold pipeline.
 */
export const createInputPipeline: CreateInputPipeline = async ({
  onAction,
}): Promise<InputPipeline> => {
  const players = new Map<string, PlayerCalibration>();

  return {
    push(playerId: string, sensorMsg: SensorMessage): void {
      if (sensorMsg.samples.length === 0) {
        return;
      }

      let state = players.get(playerId);
      if (!state) {
        state = { betaOffset: 0, gammaOffset: 0, pendingCalibrate: false };
        players.set(playerId, state);
      }

      const latest = sensorMsg.samples[sensorMsg.samples.length - 1];
      const beta = latest[7];
      const gamma = latest[8];

      if (state.pendingCalibrate) {
        state.betaOffset = beta;
        state.gammaOffset = gamma;
        state.pendingCalibrate = false;
      }

      const x = clampUnit((gamma - state.gammaOffset) / MAX_TILT_DEG);
      const y = clampUnit((beta - state.betaOffset) / MAX_TILT_DEG);

      onAction({
        playerId,
        type: "move",
        x,
        y,
      });
    },

    calibrate(playerId: string): void {
      const state = players.get(playerId);
      if (state) {
        state.pendingCalibrate = true;
      } else {
        players.set(playerId, {
          betaOffset: 0,
          gammaOffset: 0,
          pendingCalibrate: true,
        });
      }
    },

    remove(playerId: string): void {
      players.delete(playerId);
    },
  };
};
