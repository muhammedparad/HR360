import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import type { IncomingMessage, ServerResponse } from "node:http";

const API_ROUTES: Record<string, string> = {
  "/api/health": "/api/health.ts",
  "/api/employees": "/api/employees/index.ts",
  "/api/employees/roles": "/api/employees/roles.ts",
  "/api/employees/import": "/api/employees/import.ts",
  "/api/employees/invitations": "/api/employees/invitations.ts",
  "/api/invitations/accept": "/api/invitations/accept.ts",
  "/api/onboarding": "/api/onboarding/index.ts",
  "/api/webhooks/brevo": "/api/webhooks/brevo.ts",
  "/api/audit-logs": "/api/audit-logs/index.ts",
  "/api/company/settings": "/api/company/settings.ts",
  "/api/org": "/api/org/index.ts",
  "/api/attendance": "/api/attendance/index.ts",
  "/api/leave": "/api/leave/index.ts",
  "/api/documents": "/api/documents/index.ts",
  "/api/payroll": "/api/payroll/index.ts",
  "/api/notifications": "/api/notifications/index.ts",
  "/api/reports": "/api/reports/index.ts",
  "/api/support-access/grant": "/api/support-access/grant.ts",
  "/api/support-access/revoke": "/api/support-access/revoke.ts",
  "/api/support-access/exchange": "/api/support-access/exchange.ts",
  "/api/export/offboarding": "/api/export/offboarding.ts",
  "/api/agent/heartbeat": "/api/agent/heartbeat.ts",
};

function readBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8").trim();
      if (!raw) return resolve(undefined);
      try {
        resolve(JSON.parse(raw));
      } catch {
        resolve(raw);
      }
    });
  });
}

function localVercelApiPlugin(env: Record<string, string>): Plugin {
  return {
    name: "local-vercel-api",
    configureServer(server) {
      Object.assign(process.env, env);
      server.middlewares.use(async (req, res: ServerResponse, next) => {
        const urlObj = new URL(req.url ?? "/", "http://localhost");
        const modulePath = API_ROUTES[urlObj.pathname];
        if (!modulePath) return next();

        try {
          const body =
            req.method === "GET" || req.method === "HEAD"
              ? undefined
              : await readBody(req);
          const query = Object.fromEntries(urlObj.searchParams.entries());
          const vercelReq = Object.assign(req, { body, query });

          const vercelRes = {
            statusCode: 200,
            status(code: number) {
              res.statusCode = code;
              return this;
            },
            json(payload: unknown) {
              if (!res.headersSent) {
                res.setHeader("Content-Type", "application/json");
              }
              res.end(JSON.stringify(payload));
              return this;
            },
          };

          const mod = await server.ssrLoadModule(modulePath);
          await mod.default(vercelReq, vercelRes);
        } catch (err) {
          res.statusCode = 500;
          res.setHeader("Content-Type", "application/json");
          res.end(
            JSON.stringify({
              error: err instanceof Error ? err.message : "Local API error",
            })
          );
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  return {
    plugins: [react(), tailwindcss(), localVercelApiPlugin(env)],
  };
});
