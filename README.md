# Digital Petti HR360

Centrally managed, customer-hosted, single-tenant HR platform.

## Architecture & Specifications
All frozen v1.0 specifications live in `docs/`:
- `docs/architecture/system-design.md` — Topology, ADRs, Control Plane offline independence
- `docs/database/client-schema.md` — Client HR360 Supabase PostgreSQL schema & RLS
- `docs/database/control-plane-schema.md` — Digital Petti Control Plane schema (zero HR PII)
- `docs/api/contracts.md` — Frozen API contracts (v1.0)
- `docs/security/security-and-permissions.md` — RBAC matrix, env vars, PII scrubber
- `docs/deployment/first-client-runbook.md` — Client #1 Vercel + Supabase deployment runbook

## Local Setup

1. **Prerequisites:** Node.js `>=20` and `pnpm >=9`.
2. **Install dependencies:**
   ```bash
   pnpm install
   ```
3. **Configure environment variables:**
   ```bash
   cp .env.example .env
   ```
4. **Build & Typecheck all packages and apps:**
   ```bash
   pnpm typecheck
   pnpm build
   ```
5. **Run applications locally:**
   * HR360 Client App (`http://localhost:5173`): `pnpm dev:web`
   * Control Plane Frontend (`http://localhost:5174`): `pnpm dev:cp-frontend`
   * Control Plane NestJS Backend (`http://localhost:4000/v1`): `pnpm dev:cp-backend`
