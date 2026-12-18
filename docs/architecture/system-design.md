# HR360 Architecture Specification v1.0 — System Design & ADRs

**Status:** Frozen for MVP v1.0  
**Owner:** Digital Petti (`digital-petti/hr360`)  
**Model:** Centrally Managed, Customer-Hosted, Single-Tenant

---

## 1. Core Architectural Principles

1. **Control Plane Independence (Offline Resilience):**  
   HR360 **must remain 100% operational** for everyday HR tasks (login, employees, attendance, leave) even if the Digital Petti Control Plane is offline, unreachable, or disconnected. The Control Plane is an optional management and observability layer, never a runtime dependency.
2. **Strict Tenant & Data Isolation:**  
   Every client owns an independent Vercel project (frontend + `/api` serverless functions) and an independent Supabase project (PostgreSQL, Auth, Storage). Zero shared HR databases.
3. **Configuration Over Code Forks:**  
   One master private repository (`digital-petti/hr360`). Client differences are driven by `company_settings` in the client database and deployment environment variables—never per-client Git branches.
4. **Prebuilt Artifact Delivery:**  
   Client hosting accounts never receive read access to Digital Petti's private GitHub repository. CI/CD builds and tests once, then deploys prebuilt artifacts (`vercel deploy --prebuilt` or Docker image for Render).
5. **Server-Side Security Boundary:**  
   Sensitive operations (user provisioning, `SUPABASE_SERVICE_ROLE_KEY`, telemetry signing, break-glass support sessions) execute exclusively in server-side functions (`/api/*`), never in browser JavaScript.

---

## 2. System Topology (MVP v1.0)

```
┌────────────────────────────────────────────────────────────────────┐
│                   Digital Petti Control Plane                      │
│  ┌──────────────────────┐        ┌──────────────────────────────┐  │
│  │  React Admin UI      │───────▶│  NestJS Backend API          │  │
│  └──────────────────────┘        │  - Client & Install Registry │  │
│                                  │  - Release & Deploy Manager  │  │
│                                  │  - Health & Redacted Errors  │  │
│                                  │  - Audit Logs                │  │
│                                  └──────────────┬───────────────┘  │
│                                                 │                  │
│                                  ┌──────────────▼───────────────┐  │
│                                  │  Control Plane Supabase      │  │
│                                  │  (Zero Employee/HR PII)      │  │
│                                  └──────────────────────────────┘  │
└─────────────────────────────────────────────────▲──────────────────┘
                                                  │ Optional, Signed,
                                                  │ Allowlisted HTTPS
┌─────────────────────────────────────────────────┴──────────────────┐
│                 Client Installation (Isolated)                     │
│  ┌──────────────────────┐        ┌──────────────────────────────┐  │
│  │  HR360 Web (React +  │───────▶│  Vercel Serverless (/api/*)  │  │
│  │  Vite + Tailwind)    │        │  - Admin & Auth Helpers      │  │
│  │  EN / AR (RTL)       │        │  - Telemetry & Health Agent  │  │
│  └──────────┬───────────┘        │  - Break-Glass Support API   │  │
│             │                    └──────────────┬───────────────┘  │
│             ▼                                   ▼                  │
│  ┌──────────────────────────────────────────────────────────────┐  │
│  │  Client-Owned Supabase Project                               │  │
│  │  PostgreSQL (RLS)  |  Supabase Auth  |  Supabase Storage     │  │
│  └──────────────────────────────────────────────────────────────┘  │
└────────────────────────────────────────────────────────────────────┘
```

---

## 3. Revised MVP v1.0 Repository Structure

```text
hr360/
├── apps/
│   ├── web/                        # HR360 Client App (React + Vite + Tailwind)
│   │   ├── src/                    # Frontend (EN/AR RTL, Core HR, Attendance, Leave)
│   │   └── api/                    # Vercel Serverless Functions (/api/*)
│   └── control-plane/
│       ├── frontend/               # Digital Petti Super Admin UI (React + Vite)
│       └── backend/                # NestJS Control Plane API
├── packages/
│   ├── ui/                         # Shared accessible UI primitives (RTL-aware)
│   ├── hr-core/                    # Shared HR domain types, Zod schemas, currency/date utils
│   ├── monitoring/                 # Allowlisted telemetry client & PII scrubber
│   └── config/                     # Shared TypeScript, ESLint, Tailwind presets
├── supabase/
│   ├── client/
│   │   └── migrations/             # Versioned SQL migrations for client HR360 DBs
│   └── control-plane/
│       └── migrations/             # Versioned SQL migrations for Control Plane DB
├── deployment/
│   ├── vercel/                     # Prebuilt deployment configs & templates
│   ├── render/                     # Future Render adapter configs
│   └── scripts/                    # Migration runner & prebuilt deploy scripts
├── docs/
│   ├── architecture/
│   ├── api/
│   ├── database/
│   ├── security/
│   ├── deployment/
│   ├── compliance/
│   └── onboarding/
├── .github/
│   └── workflows/                  # CI tests, build artifact, release tagging
├── package.json
├── pnpm-workspace.yaml
└── README.md
```

---

## 4. Architecture Decision Records (ADRs)

| ID | Decision | Rationale |
| --- | --- | --- |
| **ADR-001** | **Vercel (React + Vite + `/api` Functions) + Supabase** for Client #1 | Simplest production stack with a true server-side boundary for secrets; backend logic kept modular for future Render adapter. |
| **ADR-002** | **NestJS + Separate Supabase Project** for Control Plane | Strong typing, DI, guards, and job scheduling needed for multi-client orchestration, audit logs, and provider adapters. |
| **ADR-003** | **MVP v1.0 Scope: Core HR + Basic Attendance & Leave** | Delivers immediate client value while keeping schema extensible (`NUMERIC(14,3)` / policy tables) for Phase 2 Payroll & Oman WPS/SPF. |
| **ADR-004** | **Prebuilt Artifact Deployments** | Eliminates need to grant clients read access to the private master repository. |
| **ADR-005** | **Allowlisted Telemetry + Scrubber** | Regex redaction alone is insufficient; only explicitly allowlisted, PII-free fields may leave the client installation. |
| **ADR-006** | **Defer Google OAuth to Phase 2** | Avoids Google App Verification delays blocking Client #1 go-live. |
