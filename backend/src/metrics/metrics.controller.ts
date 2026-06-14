import { Controller, Get, Res } from '@nestjs/common';
import type { Response } from 'express';
import { PrismaService } from '../prisma/prisma.service';

@Controller('metrics')
export class MetricsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('summary')
  async summary() {
    const all = await this.prisma.metricsLog.findMany({
      orderBy: { recordedAt: 'desc' },
      take: 1000,
    });

    const byEndpoint = new Map<string, number[]>();
    for (const m of all) {
      const arr = byEndpoint.get(m.endpoint) || [];
      arr.push(m.durationMs);
      byEndpoint.set(m.endpoint, arr);
    }

    return Array.from(byEndpoint.entries()).map(([endpoint, durations]) => {
      durations.sort((a, b) => a - b);
      const p = (q: number) => durations[Math.floor((durations.length - 1) * q)];
      return {
        endpoint,
        count: durations.length,
        p50: p(0.5),
        p95: p(0.95),
        p99: p(0.99),
        avg: durations.reduce((a, b) => a + b, 0) / durations.length,
      };
    });
  }

  @Get('export')
  async exportCsv(@Res() res: Response) {
    const logs = await this.prisma.metricsLog.findMany({
      orderBy: { recordedAt: 'desc' },
    });
    const header = 'endpoint,duration_ms,memory_mb,cache_hit,recorded_at\n';
    const rows = logs
      .map(
        (l) =>
          `${l.endpoint},${l.durationMs},${l.memoryMb || 0},${l.cacheHit},${l.recordedAt.toISOString()}`,
      )
      .join('\n');
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename=metrics.csv');
    res.send(header + rows);
  }
}
