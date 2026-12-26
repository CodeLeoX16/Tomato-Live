// src/server.ts
import { env } from "./config/env";
import { prisma } from "./config/prisma";
import { logger } from "./common/logger";
import { createApp } from "./app";
import { startDispatchWorkers } from "./modules/dispatch/dispatch.worker";

async function main() {
  await prisma.$connect();
  const app = createApp();
  const workers = startDispatchWorkers();

  const server = app.listen(env.PORT, () => {
    logger.info({ port: env.PORT }, "Tomato Live server listening");
  });

  const shutdown = async () => {
    logger.info("Shutting down gracefully...");
    server.close();
    await workers.dispatchWorker.close();
    await workers.expiryWorker.close();
    await prisma.$disconnect();
    process.exit(0);
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((err) => {
  logger.error({ err }, "Fatal startup error");
  process.exit(1);
});