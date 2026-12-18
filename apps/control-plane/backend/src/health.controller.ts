import { Controller, Get } from "@nestjs/common";

@Controller("health")
export class HealthController {
  @Get()
  getHealth() {
    return {
      status: "ok",
      service: "hr360-control-plane",
      timestamp: new Date().toISOString(),
    };
  }
}
