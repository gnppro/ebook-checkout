import { Test } from '@nestjs/testing';
import type { Response } from 'express';
import { HealthController } from './health.controller';
import { HealthService, type HealthReport } from './health.service';

describe('HealthController', () => {
  let controller: HealthController;
  let service: { check: jest.Mock<Promise<HealthReport>> };

  const mockResponse = () => {
    const res = { status: jest.fn() } as unknown as Response;
    (res.status as jest.Mock).mockReturnValue(res);
    return res;
  };

  beforeEach(async () => {
    service = { check: jest.fn() };
    const moduleRef = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [{ provide: HealthService, useValue: service }],
    }).compile();
    controller = moduleRef.get(HealthController);
  });

  it('returns 200 when all checks pass', async () => {
    const report: HealthReport = {
      status: 'ok',
      timestamp: new Date().toISOString(),
      version: '1.0.0',
      checks: { database: 'ok', redis: 'ok' },
    };
    service.check.mockResolvedValue(report);
    const res = mockResponse();

    await expect(controller.check(res)).resolves.toEqual(report);
    expect(res.status).toHaveBeenCalledWith(200);
  });

  it('returns 503 when a dependency is degraded', async () => {
    const report: HealthReport = {
      status: 'degraded',
      timestamp: new Date().toISOString(),
      version: '1.0.0',
      checks: { database: 'ok', redis: 'error' },
    };
    service.check.mockResolvedValue(report);
    const res = mockResponse();

    await controller.check(res);
    expect(res.status).toHaveBeenCalledWith(503);
  });
});
