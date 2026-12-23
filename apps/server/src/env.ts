import { existsSync } from "node:fs";
import path from "node:path";

export interface ServerEnv {
  port: number;
  tlsCertPath: string;
  tlsKeyPath: string;
}

export function loadServerEnv(repoRoot: string): ServerEnv {
  const envFile = path.join(repoRoot, ".env");
  if (existsSync(envFile) && typeof process.loadEnvFile === "function") {
    process.loadEnvFile(envFile);
  }

  const rawPort = Number(process.env.PORT ?? "8443");
  const port = Number.isInteger(rawPort) && rawPort > 0 && rawPort <= 65535 ? rawPort : 8443;

  const tlsCertPath = path.resolve(
    repoRoot,
    process.env.TLS_CERT_PATH ?? "certs/localhost.pem",
  );
  const tlsKeyPath = path.resolve(
    repoRoot,
    process.env.TLS_KEY_PATH ?? "certs/localhost-key.pem",
  );

  return { port, tlsCertPath, tlsKeyPath };
}
