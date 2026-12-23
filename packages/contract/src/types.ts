export const CONTRACT_VERSION = 1 as const;

export type FighterId = "spatula" | "mothra" | "gordon";
export type Platform = "ios" | "android";

/**
 * [tMs, ax, ay, az, gx, gy, gz, beta, gamma]
 */
export type SensorSample = readonly [
  tMs: number,
  ax: number,
  ay: number,
  az: number,
  gx: number,
  gy: number,
  gz: number,
  beta: number,
  gamma: number,
];

export interface JoinMessage {
  t: "join";
  v: 1;
  room: string;
  name: string;
  fighter: FighterId;
  platform: Platform;
  rejoinToken?: string;
}

export interface CalibrateMessage {
  t: "calibrate";
  v: 1;
}

export interface SensorMessage {
  t: "sensor";
  v: 1;
  seq: number;
  samples: SensorSample[];
}

export type PhoneToServerMessage = JoinMessage | CalibrateMessage | SensorMessage;

export type ServerErrorCode = "no_room" | "room_full" | "bad_version" | "bad_name";

export interface JoinedMessage {
  t: "joined";
  playerId: string;
  color: string;
  rejoinToken: string;
}

export interface ErrorMessage {
  t: "error";
  code: ServerErrorCode;
}

export type FeedbackKind = "hit" | "special_ready" | "bomb" | "ko";

export interface FeedbackMessage {
  t: "feedback";
  kind: FeedbackKind;
}

export interface StatusMessage {
  t: "status";
  hp: number;
  charge: number;
}

export type ServerToPhoneMessage =
  | JoinedMessage
  | ErrorMessage
  | FeedbackMessage
  | StatusMessage;

export interface MoveAction {
  playerId: string;
  type: "move";
  x: number;
  y: number;
}

export interface GestureAction {
  playerId: string;
  type: "swing" | "thrust" | "shake";
  strength: number;
  confidence: number;
  t: number;
}

export interface ShieldAction {
  playerId: string;
  type: "shield";
  active: boolean;
}

export type Action = MoveAction | GestureAction | ShieldAction;

export type InputMode = "model" | "threshold";

export interface InputPipeline {
  push(playerId: string, sensorMsg: SensorMessage): void;
  calibrate(playerId: string): void;
  remove(playerId: string): void;
}

export interface InputPipelineOptions {
  onAction: (action: Action) => void;
  mode: InputMode;
}

export type CreateInputPipeline = (
  options: InputPipelineOptions,
) => Promise<InputPipeline>;

export type CommentaryPriority = 1 | 2 | 3;

export interface SayPayload {
  text: string;
  priority: CommentaryPriority;
}

export interface CommentatorOptions {
  say: (payload: SayPayload) => void;
}

export interface Commentator {
  handle(event: GameEvent): void;
  stop(): void;
}

export type CreateCommentator = (options: CommentatorOptions) => Commentator;

export interface EventPlayerInfo {
  id: string;
  name: string;
  fighter: FighterId;
}

export interface MatchStartEvent {
  t: number;
  matchId: string;
  type: "match_start";
  mode: string;
  players: EventPlayerInfo[];
}

export interface HitEvent {
  t: number;
  matchId: string;
  type: "hit";
  attacker: string;
  victim: string;
  damage: number;
  move: string;
  hpLeft: number;
}

export interface KoEvent {
  t: number;
  matchId: string;
  type: "ko";
  victim: string;
  by: string | "lava" | "duck" | "bomb";
}

export interface SpecialEvent {
  t: number;
  matchId: string;
  type: "special";
  player: string;
}

export interface PowerupEvent {
  t: number;
  matchId: string;
  type: "powerup";
  player: string;
  item: string;
}

export interface DuckStompEvent {
  t: number;
  matchId: string;
  type: "duck_stomp";
  victims: string[];
}

export interface BombPassEvent {
  t: number;
  matchId: string;
  type: "bomb_pass";
  from: string;
  to: string;
}

export interface MatchEndEvent {
  t: number;
  matchId: string;
  type: "match_end";
  winner: string | null;
}

export type GameEvent =
  | MatchStartEvent
  | HitEvent
  | KoEvent
  | SpecialEvent
  | PowerupEvent
  | DuckStompEvent
  | BombPassEvent
  | MatchEndEvent;
