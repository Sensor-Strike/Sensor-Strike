import Phaser from "phaser";
import QRCode from "qrcode";
import type { Action, FighterId } from "@phone-arena/contract";

interface PlayerSnapshot {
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

interface ArenaSnapshot {
  tick: number;
  arenaWidth: number;
  arenaHeight: number;
  players: PlayerSnapshot[];
}

interface RoomPlayerMeta {
  id: string;
  name: string;
  fighter: FighterId;
  color: string;
  source: "phone" | "keyboard";
}

interface RenderSprite {
  circle: Phaser.GameObjects.Arc;
  label: Phaser.GameObjects.Text;
  targetX: number;
  targetY: number;
}

const roomCodeEl = document.getElementById("room-code")!;
const qrImgEl = document.getElementById("qr-img") as HTMLImageElement;
const controllerUrlEl = document.getElementById("controller-url")!;
const playersListEl = document.getElementById("players-list")!;
const kb1Btn = document.getElementById("kb1-btn") as HTMLButtonElement;
const kb2Btn = document.getElementById("kb2-btn") as HTMLButtonElement;

let currentRoomCode: string | null = null;
let latestSnapshot: ArenaSnapshot | null = null;

class ArenaScene extends Phaser.Scene {
  private readonly sprites = new Map<string, RenderSprite>();

  constructor() {
    super("ArenaScene");
  }

  create(): void {
    this.cameras.main.setBackgroundColor("#0b1220");
    const g = this.add.graphics();
    g.lineStyle(1, 0x1e293b, 1);
    for (let x = 0; x <= 960; x += 60) {
      g.lineBetween(x, 0, x, 540);
    }
    for (let y = 0; y <= 540; y += 60) {
      g.lineBetween(0, y, 960, y);
    }
  }

  update(): void {
    if (!latestSnapshot) return;

    const activeIds = new Set<string>();
    for (const p of latestSnapshot.players) {
      activeIds.add(p.id);
      let entry = this.sprites.get(p.id);
      const hexColor = Number.parseInt(p.color.replace("#", ""), 16);

      if (!entry) {
        const circle = this.add.circle(p.x, p.y, 22, hexColor);
        circle.setStrokeStyle(3, 0xffffff, 0.9);
        const label = this.add.text(p.x, p.y - 34, p.name, {
          fontSize: "14px",
          color: "#f8fafc",
          fontFamily: "system-ui, sans-serif",
        });
        label.setOrigin(0.5, 0.5);
        entry = { circle, label, targetX: p.x, targetY: p.y };
        this.sprites.set(p.id, entry);
      } else {
        entry.targetX = p.x;
        entry.targetY = p.y;
        entry.circle.setFillStyle(hexColor);
        entry.label.setText(p.name);
      }

      entry.circle.x = Phaser.Math.Linear(entry.circle.x, entry.targetX, 0.35);
      entry.circle.y = Phaser.Math.Linear(entry.circle.y, entry.targetY, 0.35);
      entry.label.x = entry.circle.x;
      entry.label.y = entry.circle.y - 34;
    }

    for (const [id, entry] of this.sprites.entries()) {
      if (!activeIds.has(id)) {
        entry.circle.destroy();
        entry.label.destroy();
        this.sprites.delete(id);
      }
    }
  }
}

new Phaser.Game({
  type: Phaser.AUTO,
  parent: "arena-container",
  width: 960,
  height: 540,
  scene: [ArenaScene],
});

const wsProtocol = location.protocol === "https:" ? "wss:" : "ws:";
const ws = new WebSocket(`${wsProtocol}//${location.host}/screen-ws`);

const kbState = {
  kb1: { playerId: null as string | null, lastX: 0, lastY: 0 },
  kb2: { playerId: null as string | null, lastX: 0, lastY: 0 },
};

const pressedKeys = new Set<string>();

function updateRoomHeader(code: string): void {
  currentRoomCode = code;
  roomCodeEl.textContent = code;
  const controllerUrl = `${location.origin}/controller?room=${code}`;
  controllerUrlEl.textContent = controllerUrl;
  void QRCode.toDataURL(controllerUrl, { width: 160, margin: 1 }).then((dataUrl) => {
    qrImgEl.src = dataUrl;
  });
}

function renderPlayersList(players: RoomPlayerMeta[]): void {
  playersListEl.replaceChildren();
  for (const p of players) {
    const li = document.createElement("li");
    li.className = "player-item";

    const swatch = document.createElement("span");
    swatch.className = "dot-swatch";
    swatch.style.backgroundColor = p.color;

    const nameSpan = document.createElement("span");
    nameSpan.textContent = `${p.name} (${p.source})`;

    li.append(swatch, nameSpan);
    playersListEl.append(li);
  }
}

function sendAction(action: Action): void {
  if (!currentRoomCode || ws.readyState !== WebSocket.OPEN) return;
  ws.send(JSON.stringify({ t: "action", room: currentRoomCode, action }));
}

function syncKeyboardMoves(): void {
  if (kbState.kb1.playerId) {
    const x = (pressedKeys.has("KeyD") ? 1 : 0) - (pressedKeys.has("KeyA") ? 1 : 0);
    const y = (pressedKeys.has("KeyS") ? 1 : 0) - (pressedKeys.has("KeyW") ? 1 : 0);
    if (x !== kbState.kb1.lastX || y !== kbState.kb1.lastY) {
      kbState.kb1.lastX = x;
      kbState.kb1.lastY = y;
      sendAction({ playerId: kbState.kb1.playerId, type: "move", x, y });
    }
  }

  if (kbState.kb2.playerId) {
    const x =
      (pressedKeys.has("ArrowRight") ? 1 : 0) - (pressedKeys.has("ArrowLeft") ? 1 : 0);
    const y =
      (pressedKeys.has("ArrowDown") ? 1 : 0) - (pressedKeys.has("ArrowUp") ? 1 : 0);
    if (x !== kbState.kb2.lastX || y !== kbState.kb2.lastY) {
      kbState.kb2.lastX = x;
      kbState.kb2.lastY = y;
      sendAction({ playerId: kbState.kb2.playerId, type: "move", x, y });
    }
  }
}

window.addEventListener("keydown", (e) => {
  if (!pressedKeys.has(e.code)) {
    pressedKeys.add(e.code);
    syncKeyboardMoves();
  }
});

window.addEventListener("keyup", (e) => {
  if (pressedKeys.delete(e.code)) {
    syncKeyboardMoves();
  }
});

kb1Btn.addEventListener("click", () => {
  if (!currentRoomCode || ws.readyState !== WebSocket.OPEN) return;
  if (kbState.kb1.playerId) {
    ws.send(
      JSON.stringify({
        t: "leave_local",
        room: currentRoomCode,
        playerId: kbState.kb1.playerId,
      }),
    );
    kbState.kb1.playerId = null;
    kb1Btn.textContent = "Join Keyboard P1 (WASD)";
    kb1Btn.classList.remove("active");
  } else {
    ws.send(
      JSON.stringify({
        t: "join_local",
        room: currentRoomCode,
        name: "KB1",
        fighter: "spatula",
      }),
    );
  }
});

kb2Btn.addEventListener("click", () => {
  if (!currentRoomCode || ws.readyState !== WebSocket.OPEN) return;
  if (kbState.kb2.playerId) {
    ws.send(
      JSON.stringify({
        t: "leave_local",
        room: currentRoomCode,
        playerId: kbState.kb2.playerId,
      }),
    );
    kbState.kb2.playerId = null;
    kb2Btn.textContent = "Join Keyboard P2 (Arrows)";
    kb2Btn.classList.remove("active");
  } else {
    ws.send(
      JSON.stringify({
        t: "join_local",
        room: currentRoomCode,
        name: "KB2",
        fighter: "gordon",
      }),
    );
  }
});

ws.addEventListener("open", () => {
  const params = new URLSearchParams(location.search);
  const existingRoom = params.get("room");
  if (existingRoom) {
    ws.send(JSON.stringify({ t: "watch_room", room: existingRoom.toUpperCase() }));
  } else {
    ws.send(JSON.stringify({ t: "create_room" }));
  }
});

ws.addEventListener("message", (event) => {
  const msg = JSON.parse(String(event.data)) as Record<string, unknown>;
  if (msg.t === "room_created" && typeof msg.room === "string") {
    updateRoomHeader(msg.room);
  } else if (msg.t === "room_state") {
    if (typeof msg.room === "string" && currentRoomCode !== msg.room) {
      updateRoomHeader(msg.room);
    }
    latestSnapshot = msg.snapshot as ArenaSnapshot;
    renderPlayersList(msg.players as RoomPlayerMeta[]);
  } else if (msg.t === "local_joined" && typeof msg.playerId === "string") {
    if (msg.name === "KB1") {
      kbState.kb1.playerId = msg.playerId;
      kb1Btn.textContent = "Leave Keyboard P1 (WASD)";
      kb1Btn.classList.add("active");
    } else if (msg.name === "KB2") {
      kbState.kb2.playerId = msg.playerId;
      kb2Btn.textContent = "Leave Keyboard P2 (Arrows)";
      kb2Btn.classList.add("active");
    }
  }
});
