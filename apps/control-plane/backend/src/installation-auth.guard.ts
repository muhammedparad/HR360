import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { CpStoreService } from "./cp-store.service";

@Injectable()
export class InstallationAuthGuard implements CanActivate {
  constructor(private readonly store: CpStoreService) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<{
      headers: Record<string, string | undefined>;
      params?: Record<string, string | undefined>;
    }>();

    const auth = req.headers["authorization"];
    const installationId =
      req.headers["x-installation-id"] ?? req.params?.["id"];
    const timestampRaw = req.headers["x-timestamp"];
    const nonce = req.headers["x-nonce"];

    if (!auth?.startsWith("Bearer ") || !installationId || !timestampRaw || !nonce) {
      throw new UnauthorizedException(
        "Missing installation auth headers (Authorization, X-Installation-Id, X-Timestamp, X-Nonce)"
      );
    }

    const token = auth.slice("Bearer ".length).trim();
    const timestampMs = Number(timestampRaw);
    if (!Number.isFinite(timestampMs)) {
      throw new UnauthorizedException("Invalid X-Timestamp");
    }

    if (!this.store.consumeNonce(nonce, timestampMs)) {
      throw new UnauthorizedException("Expired timestamp or replayed X-Nonce");
    }

    if (!this.store.verifyInstallationToken(installationId, token)) {
      this.store.logAudit(
        "installation",
        "installation.auth_failed",
        "installations",
        installationId,
        "denied"
      );
      throw new UnauthorizedException("Invalid or revoked installation token");
    }

    return true;
  }
}
