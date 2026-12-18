import { Module } from "@nestjs/common";
import { HealthController } from "./health.controller";
import { InstallationsController } from "./installations.controller";
import { ClientsController } from "./clients.controller";
import { ReleasesController } from "./releases.controller";
import { CpStoreService } from "./cp-store.service";

@Module({
  imports: [],
  controllers: [
    HealthController,
    ClientsController,
    InstallationsController,
    ReleasesController,
  ],
  providers: [CpStoreService],
})
export class AppModule {}
