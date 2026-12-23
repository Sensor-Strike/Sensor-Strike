# Phone Arena contract v1

## Folders and owners (npm workspaces, TypeScript, Node 26 LTS)
- Root config (`AGENTS.md`, `package.json`, `tsconfig.base.json`, `.github/CODEOWNERS`): shared (changes require both developers)
- `apps/server`: A — HTTPS + WebSocket, rooms, game loop
- `apps/screen`: A — Phaser renderer on the PC
- `packages/engine`: A — game rules, no browser or network code
- `packages/contract`: A creates it from this file; later changes need both
- `apps/controller`: B — phone page, builds to `apps/controller/dist`
- `packages/input`: B — sensor data in, actions out
- `packages/commentator`: B — game events in, commentary out
- `ml/`, `tools/`: B — training, data, recorder, dev relay, evals

## URLs
- Server: `https://<PC-IP or tunnel>:8443`
- Phone: `/controller?room=ABCD` (serves `apps/controller/dist`)
- Socket: `/ws` (wss, same host)

## Phone -> server (JSON)
- `{t:"join", v:1, room, name, fighter:"spatula" | "mothra" | "gordon", platform:"ios" | "android", rejoinToken?}`
- `{t:"calibrate", v:1}`
- `{t:"sensor", v:1, seq, samples: [[tMs,ax,ay,az,gx,gy,gz,beta,gamma]]}`
- `name`: 1-12 letters, digits or spaces. Server rejects anything else.
- `sensor`: one batch every 40 ms, about 50-60 samples per second.
- `ax..az`: m/s^2 without gravity. `gx..gz`: deg/s (alpha, beta, gamma rates).
- `beta, gamma`: tilt angles in degrees. `tMs`: ms since page load.
- The phone normalises signs so iOS and Android match.

## Server -> phone
- `{t:"joined", playerId, color, rejoinToken}`
- `{t:"error", code:"no_room"|"room_full"|"bad_version"|"bad_name"}`
- `{t:"feedback", kind:"hit"|"special_ready"|"bomb"|"ko"}`
- `{t:"status", hp:0..100, charge:0..1}`

## packages/input (B implements, A calls)
`createInputPipeline({onAction, mode: "model" | "threshold"}) -> Promise<{push(playerId, sensorMsg), calibrate(playerId), remove(playerId)}>`

`Action =`
- `{playerId, type:"move", x:-1..1, y:-1..1}` // +x right, +y down
- `| {playerId, type:"swing" | "thrust" | "shake", strength:0..1, confidence:0..1, t}`
- `| {playerId, type:"shield", active:boolean}`

## packages/commentator (B implements, A calls)
`createCommentator({say}) -> {handle(event), stop()}`
`say({text, priority:1|2|3})`

Every event has `{t, matchId, type}`:
- `match_start`: `{mode, players: [{id, name, fighter}]}`
- `hit`: `{attacker, victim, damage, move, hpLeft}`
- `ko`: `{victim, by: playerId | "lava" | "duck" | "bomb"}`
- `special`: `{player}`
- `powerup`: `{player, item}`
- `duck_stomp`: `{victims: [playerId]}`
- `bomb_pass`: `{from, to}`
- `match_end`: `{winner: playerId | null}`
