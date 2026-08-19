import { app } from './app.js';
import { env } from './config/env.config.js';
import { logger } from './utils/logger.js';
import { prisma } from './repositories/prisma.client.js';

const server = app.listen(env.PORT, () => {
  logger.info(`🚀 LifeLink Nexus API Server listening on port ${env.PORT} [${env.NODE_ENV}]`);
  logger.info(`🔗 Base API URL: http://localhost:${env.PORT}/api/v1`);
  logger.info(`🩺 Health Check: http://localhost:${env.PORT}/api/v1/health`);
});

const gracefulShutdown = async (signal: string) => {
  logger.warn(`Received ${signal}. Gracefully shutting down LifeLink Nexus server...`);
  server.close(async () => {
    logger.info('HTTP server closed.');
    await prisma.$disconnect();
    logger.info('Database connection closed.');
    process.exit(0);
  });

  setTimeout(() => {
    logger.error('Forced shutdown due to timeout.');
    process.exit(1);
  }, 10000);
};

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
