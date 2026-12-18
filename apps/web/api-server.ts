import type { IncomingMessage, ServerResponse } from "node:http";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import healthHandler from "./api/health";
import employeesHandler from "./api/employees/index";
import employeeRolesHandler from "./api/employees/roles";
import auditLogsHandler from "./api/audit-logs/index";
import companySettingsHandler from "./api/company/settings";
import orgHandler from "./api/org/index";
import attendanceHandler from "./api/attendance/index";
import leaveHandler from "./api/leave/index";
import documentsHandler from "./api/documents/index";
import payrollHandler from "./api/payroll/index";
import notificationsHandler from "./api/notifications/index";
import reportsHandler from "./api/reports/index";
import supportGrantHandler from "./api/support-access/grant";
import supportRevokeHandler from "./api/support-access/revoke";
import supportExchangeHandler from "./api/support-access/exchange";
import offboardingHandler from "./api/export/offboarding";
import heartbeatHandler from "./api/agent/heartbeat";
import onboardingHandler from "./api/onboarding/index";
import employeeImportHandler from "./api/employees/import";
import employeeInvitationsHandler from "./api/employees/invitations";
import invitationAcceptHandler from "./api/invitations/accept";
import brevoWebhookHandler from "./api/webhooks/brevo";

type RouteHandler = (req: VercelRequest, res: VercelResponse) => Promise<unknown> | unknown;

const ROUTES: Record<string, RouteHandler> = {
  "/api/health": healthHandler,
  "/api/employees": employeesHandler,
  "/api/employees/roles": employeeRolesHandler,
  "/api/employees/import": employeeImportHandler,
  "/api/employees/invitations": employeeInvitationsHandler,
  "/api/invitations/accept": invitationAcceptHandler,
  "/api/onboarding": onboardingHandler,
  "/api/webhooks/brevo": brevoWebhookHandler,
  "/api/audit-logs": auditLogsHandler,
  "/api/company/settings": companySettingsHandler,
  "/api/org": orgHandler,
  "/api/attendance": attendanceHandler,
  "/api/leave": leaveHandler,
  "/api/documents": documentsHandler,
  "/api/payroll": payrollHandler,
  "/api/notifications": notificationsHandler,
  "/api/reports": reportsHandler,
  "/api/support-access/grant": supportGrantHandler,
  "/api/support-access/revoke": supportRevokeHandler,
  "/api/support-access/exchange": supportExchangeHandler,
  "/api/export/offboarding": offboardingHandler,
  "/api/agent/heartbeat": heartbeatHandler,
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

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const urlObj = new URL(req.url ?? "/", "http://localhost");
  const normalizedPath =
    urlObj.pathname.length > 1 && urlObj.pathname.endsWith("/")
      ? urlObj.pathname.slice(0, -1)
      : urlObj.pathname;

  const routeHandler = ROUTES[normalizedPath];
  if (!routeHandler) {
    res.statusCode = 404;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ error: "API route not found", path: normalizedPath }));
    return;
  }

  try {
    const existingBody = (req as { body?: unknown }).body;
    const body =
      existingBody !== undefined
        ? existingBody
        : req.method === "GET" || req.method === "HEAD"
          ? undefined
          : await readBody(req);

    const query = Object.fromEntries(urlObj.searchParams.entries());
    const vercelReq = Object.assign(req, { body, query }) as VercelRequest;

    const vercelRes = Object.assign(res, {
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
      send(payload: unknown) {
        if (typeof payload === "string" || Buffer.isBuffer(payload)) {
          res.end(payload);
        } else {
          if (!res.headersSent) {
            res.setHeader("Content-Type", "application/json");
          }
          res.end(JSON.stringify(payload));
        }
        return this;
      },
    }) as unknown as VercelResponse;

    await routeHandler(vercelReq, vercelRes);
  } catch (err) {
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader("Content-Type", "application/json");
    }
    res.end(
      JSON.stringify({
        error: err instanceof Error ? err.message : "Internal server error",
      })
    );
  }
}
