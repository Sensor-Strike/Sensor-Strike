# AGENTS.md

## 1. Binding Contract Rule
- `CONTRACT.md` is authoritative for all message schemas, URLs, package interfaces, and folder ownership.
- Never modify `CONTRACT.md` or `packages/contract` silently. If something is missing, ambiguous, or appears wrong, stop and ask both developers before making any change.

## 2. Strict Folder Ownership
Folder ownership matches `CONTRACT.md` and `.github/CODEOWNERS`:
- **Shared (requires both developers)**: `CONTRACT.md`, `AGENTS.md`, `package.json`, `tsconfig.base.json`, `.github/CODEOWNERS`, `packages/contract/` (Developer A creates initial types from `CONTRACT.md`; later changes require both).
- **Developer A (`@freezedriedgummyworm`)**: `apps/server/`, `apps/screen/`, `packages/engine/`.
- **Developer B (`@Srujan-AI-ML`)**: `apps/controller/`, `packages/input/`, `packages/commentator/`, `ml/`, `tools/`.

Agent boundaries:
- Developer A's agent must never edit Developer B's folders (except creating initial stubs in `packages/input` and `packages/commentator` during M1).
- Developer B's agent must never edit Developer A's folders.

## 3. Runtime & Tooling Baseline
- **Node.js**: Node 26 LTS (`engines.node >= 24.0.0` in root `package.json`).
- **Package Management**: npm workspaces (`apps/*`, `packages/*`).
- **TypeScript**: Strict mode (`strict: true` via `tsconfig.base.json`).
- **Testing**: Vitest for TypeScript tests; `pytest` for Python ML tests in `ml/`.

## 4. Safety & Verification Rules
- Never commit `.env`, `.env.*` (except `.env.example`), API keys, TLS certificates/private keys (`*.pem`, `*.key`, `*.crt`, `certs/`), or participant names.
- Validate and rate-limit all phone network input on the server.
- Never claim tests or checks pass without executing them after the final edit and observing all reported cases pass.

## 5. Branch Workflow
- Never push directly to `main`.
- Use `dev-a/*` branches for Developer A work and `dev-b/*` branches for Developer B work, merging via Pull Requests.
