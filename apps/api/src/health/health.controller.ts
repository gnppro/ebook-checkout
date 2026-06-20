import { Controller, Get, Res } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import type { Response } from 'express';
import { HealthService } from './health.service';

@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  /**
   * Liveness/readiness probe for uptime monitors and load balancers.
   * Returns 200 when all dependencies are reachable, 503 otherwise so
   * monitors (UptimeRobot, Sentry Cron) alert on a degraded state.
   * Excluded from rate limiting so frequent polling is never throttled.
   */
  @Get()
  @SkipThrottle()
  async check(@Res({ passthrough: true }) res: Response) {
    const report = await this.healthService.check();
    res.status(report.status === 'ok' ? 200 : 503);
    return report;
  }
}
