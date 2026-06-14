import { Injectable, NestMiddleware } from '@nestjs/common';
import type { Request, Response, NextFunction } from 'express';
import { PrismaService } from '../prisma/prisma.service';

const TRACKED_PATHS = [
  '/api/v1/groups/',
  '/api/v1/students/me/reports',
];

const MB = 1024 * 1024;

@Injectable()
export class MetricsMiddleware implements NestMiddleware {
  constructor(private readonly prisma: PrismaService) {}

  use(req: Request, res: Response, next: NextFunction) {
    const path = req.originalUrl;
    const shouldTrack =
      TRACKED_PATHS.some((p) => path.includes(p)) &&
      (path.includes('/reports') || path.includes('/assignments'));

    if (!shouldTrack) {
      return next();
    }

    const start = process.hrtime.bigint();
    const startMem = process.memoryUsage().heapUsed;

    res.on('finish', () => {
      const durationMs = Number(process.hrtime.bigint() - start) / 1_000_000;
      const memDeltaMb = (process.memoryUsage().heapUsed - startMem) / MB;

      this.prisma.metricsLog
        .create({
          data: {
            endpoint: `${req.method} ${path}`,
            durationMs: Math.round(durationMs),
            memoryMb: Math.round(memDeltaMb * 100) / 100,
            cacheHit: res.getHeader('x-cache-hit') === 'true',
          },
        })
        .catch(() => {});
    });

    next();
  }
}
