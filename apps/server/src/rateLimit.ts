export interface RateLimitConfig {
  windowMs: number;
  maxSensorPerWindow: number;
  maxControlPerWindow: number;
}

export const DEFAULT_RATE_LIMIT: RateLimitConfig = {
  windowMs: 1000,
  maxSensorPerWindow: 45,
  maxControlPerWindow: 10,
};

interface BucketState {
  windowStartMs: number;
  sensorCount: number;
  controlCount: number;
}

export class SocketRateLimiter {
  private readonly buckets = new WeakMap<object, BucketState>();
  private readonly config: RateLimitConfig;

  constructor(config: RateLimitConfig = DEFAULT_RATE_LIMIT) {
    this.config = config;
  }

  allow(socket: object, kind: "sensor" | "control", nowMs: number = Date.now()): boolean {
    let bucket = this.buckets.get(socket);
    if (!bucket || nowMs - bucket.windowStartMs >= this.config.windowMs) {
      bucket = {
        windowStartMs: nowMs,
        sensorCount: 0,
        controlCount: 0,
      };
      this.buckets.set(socket, bucket);
    }

    if (kind === "sensor") {
      if (bucket.sensorCount >= this.config.maxSensorPerWindow) {
        return false;
      }
      bucket.sensorCount += 1;
      return true;
    }

    if (bucket.controlCount >= this.config.maxControlPerWindow) {
      return false;
    }
    bucket.controlCount += 1;
    return true;
  }
}
