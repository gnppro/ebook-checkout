import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import type { Redis } from 'ioredis';
import { HEALTH_REDIS_CLIENT } from './health.constants';

export type CheckStatus = 'ok' | 'error';

export interface HealthReport {
  status: 'ok' | 'degraded';
  timestamp: string;
  version: string;
  checks: {
    database: CheckStatus;
    redis: CheckStatus;
  };
}

@Injectable()
export class HealthService {
  private readonly logger = new Logger(HealthService.name);
  private readonly version =
    process.env.APP_VERSION ?? process.env.npm_package_version ?? '0.0.1';

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @Inject(HEALTH_REDIS_CLIENT) private readonly redis: Redis,
  ) {}

  async check(): Promise<HealthReport> {
    const [database, redis] = await Promise.all([
      this.checkDatabase(),
      this.checkRedis(),
    ]);

    const allOk = database === 'ok' && redis === 'ok';
    return {
      status: allOk ? 'ok' : 'degraded',
      timestamp: new Date().toISOString(),
      version: this.version,
      checks: { database, redis },
    };
  }

  private async checkDatabase(): Promise<CheckStatus> {
    try {
      await this.dataSource.query('SELECT 1');
      return 'ok';
    } catch (error) {
      this.logger.error('Database health check failed', error as Error);
      return 'error';
    }
  }

  private async checkRedis(): Promise<CheckStatus> {
    try {
      const pong = await this.redis.ping();
      return pong === 'PONG' ? 'ok' : 'error';
    } catch (error) {
      this.logger.error('Redis health check failed', error as Error);
      return 'error';
    }
  }
}
