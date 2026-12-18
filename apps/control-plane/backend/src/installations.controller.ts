import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  UseGuards,
} from "@nestjs/common";
import {
  InstallationRollbackRequestSchema,
  TelemetryBatchSchema,
} from "@hr360/hr-core";
import { CpStoreService } from "./cp-store.service";
import { InstallationAuthGuard } from "./installation-auth.guard";

@Controller()
export class InstallationsController {
  constructor(private readonly store: CpStoreService) {}

  @Get("installations")
  listInstallations() {
    return { installations: this.store.installations };
  }

  @Post("installations")
  createInstallation(
    @Body()
    body: {
      clientId: string;
      appUrl: string;
      supabaseRegion?: string;
      hostingProvider?: string;
    }
  ) {
    return this.store.createInstallation(body);
  }

  @Get("installations/:id/status")
  getInstallationStatus(@Param("id") id: string) {
    const installation = this.store.installations.find((i) => i.id === id);
    return { installation: installation ?? null };
  }

  @Post("installations/register")
  registerInstallation(
    @Body() body: { installationId: string; initialVersion?: string }
  ) {
    return this.store.registerInstallation(
      body.installationId,
      body.initialVersion ?? "1.0.0"
    );
  }

  @UseGuards(InstallationAuthGuard)
  @Post("installations/:id/rotate-key")
  rotateKey(@Param("id") id: string) {
    return this.store.rotateInstallationKey(id);
  }

  @UseGuards(InstallationAuthGuard)
  @Post("installations/:id/health")
  @HttpCode(202)
  reportHealth(
    @Param("id") id: string,
    @Body() body: { appVersion: string; status: "healthy" | "degraded" | "down" }
  ) {
    this.store.recordHealth(id, body);
    return { accepted: true };
  }

  @Post("installations/:id/rollback")
  @HttpCode(202)
  rollbackInstallation(@Param("id") id: string, @Body() body: unknown) {
    const parsed = InstallationRollbackRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    this.store.logAudit(
      "super_admin",
      "installation.rollback_requested",
      "installations",
      id,
      "success"
    );
    return {
      accepted: true,
      installationId: id,
      targetVersion: parsed.data.targetVersion,
      status: "pending_approval",
    };
  }

  @UseGuards(InstallationAuthGuard)
  @Post("telemetry/events")
  @HttpCode(202)
  ingestTelemetry(@Body() body: unknown) {
    const parsed = TelemetryBatchSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    this.store.recordTelemetry(parsed.data.events);
    return {
      accepted: true,
      count: parsed.data.events.length,
    };
  }
}
