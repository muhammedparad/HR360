import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import type { IncomingMessage, ServerResponse } from "node:http";
import { AppModule } from "./app.module";

let cachedHandler: ((req: IncomingMessage, res: ServerResponse) => void) | null = null;

async function createNestHandler() {
  const app = await NestFactory.create(AppModule);
  app.enableCors();
  app.setGlobalPrefix("v1");
  await app.init();
  return app.getHttpAdapter().getInstance() as (
    req: IncomingMessage,
    res: ServerResponse
  ) => void;
}

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse
) {
  if (!cachedHandler) {
    cachedHandler = await createNestHandler();
  }
  return cachedHandler(req, res);
}

if (!process.env.VERCEL) {
  const port = Number(process.env.PORT ?? 4000);
  void (async () => {
    const app = await NestFactory.create(AppModule);
    app.enableCors();
    app.setGlobalPrefix("v1");
    await app.listen(port);
    console.log(`Control Plane API listening on http://localhost:${port}/v1`);
  })();
}
