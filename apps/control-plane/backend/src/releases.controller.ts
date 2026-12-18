import { randomUUID } from "node:crypto";
import { Body, Controller, Get, Param, Post } from "@nestjs/common";
import { CpStoreService } from "./cp-store.service";

@Controller()
export class ReleasesController {
  constructor(private readonly store: CpStoreService) {}

  @Get("releases")
  listReleases() {
    return { releases: this.store.releases };
  }

  @Post("releases")
  createRelease(
    @Body()
    body: {
      version: string;
      changelog: string;
      migrationVersion: string;
      artifactRef: string;
    }
  ) {
    const release = {
      id: randomUUID(),
      ...body,
      status: "approved",
      createdAt: new Date().toISOString(),
    };
    this.store.releases.unshift(release);
    this.store.logAudit(
      "super_admin",
      "release.created",
      "releases",
      release.id,
      "success"
    );
    return { release };
  }

  @Post("deployments")
  createDeployment(
    @Body()
    body: {
      installationId: string;
      releaseVersion: string;
      mode?: "manual" | "automated";
    }
  ) {
    const job = {
      id: randomUUID(),
      installationId: body.installationId,
      releaseVersion: body.releaseVersion,
      mode: body.mode ?? "manual",
      status: "pending_approval",
      startedAt: new Date().toISOString(),
    };
    this.store.deployments.unshift(job);
    this.store.logAudit(
      "super_admin",
      "deployment.created",
      "deployment_jobs",
      job.id,
      "success"
    );
    return { deployment: job };
  }

  @Post("deployments/:id/approve")
  approveDeployment(@Param("id") id: string) {
    const job = this.store.deployments.find((d) => d.id === id);
    if (job) {
      job.status = "succeeded";
    }
    this.store.logAudit(
      "super_admin",
      "deployment.approved",
      "deployment_jobs",
      id,
      "success"
    );
    return { deployment: job ?? null };
  }

  @Get("monitoring/overview")
  getOverview() {
    return {
      overview: this.store.getOverview(),
      telemetryEvents: this.store.telemetryEvents,
    };
  }

  @Get("audit-events")
  getAuditEvents() {
    return { auditEvents: this.store.auditEvents };
  }
}
