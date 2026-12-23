import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadServerEnv } from "./env.js";
import { createPhoneArenaServer } from "./server.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../..");

const env = loadServerEnv(repoRoot);

if (!existsSync(env.tlsCertPath) || !existsSync(env.tlsKeyPath)) {
  console.error("Missing TLS certificate or key:");
  console.error(`  cert: ${env.tlsCertPath}`);
  console.error(`  key:  ${env.tlsKeyPath}`);
  console.error("\nGenerate local certs with mkcert (see apps/server/README.md):");
  console.error("  mkdir -p certs && mkcert -install && mkcert -cert-file certs/localhost.pem -key-file certs/localhost-key.pem localhost 127.0.0.1 <YOUR-LAN-IP>");
  process.exit(1);
}

const server = createPhoneArenaServer({
  tlsCert: readFileSync(env.tlsCertPath),
  tlsKey: readFileSync(env.tlsKeyPath),
  controllerDistDir: path.join(repoRoot, "apps/controller/dist"),
  screenDistDir: path.join(repoRoot, "apps/screen/dist"),
});

const boundPort = await server.listen(env.port);
console.log(`Phone Arena server listening on https://localhost:${boundPort}`);
console.log(`  Screen UI:     https://localhost:${boundPort}/`);
console.log(`  Phone page:    https://localhost:${boundPort}/controller?room=ABCD`);
console.log(`  Phone socket:  wss://localhost:${boundPort}/ws`);
