import 'reflect-metadata';
import { ThrottlerGuard } from '@nestjs/throttler';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { CheckoutController } from './checkout.controller';
import { CheckoutService } from './checkout.service';
import { CreateCheckoutSessionDto } from './dto/create-checkout-session.dto';

describe('CheckoutController', () => {
  it('is guarded by ThrottlerGuard', () => {
    const guards = Reflect.getMetadata(
      GUARDS_METADATA,
      CheckoutController,
    ) as unknown[];
    expect(guards).toContain(ThrottlerGuard);
  });

  it('overrides the throttle limit to 10 requests per minute', () => {
    const throttleMeta = Reflect.getMetadata(
      'THROTTLER:TTL',
      CheckoutController,
    ) as unknown;
    const options = Reflect.getMetadataKeys(CheckoutController)
      .filter((key) => String(key).toLowerCase().includes('throttler'))
      .map((key) => Reflect.getMetadata(key, CheckoutController) as unknown);

    // @Throttle stores its options under a versioned metadata key; assert
    // the configured limit/ttl are present regardless of the exact key name.
    const serialized = JSON.stringify([throttleMeta, ...options]);
    expect(serialized).toContain('10');
    expect(serialized).toContain('60000');
  });

  it('delegates session creation to CheckoutService', async () => {
    const response = {
      sessionId: 'pi_1',
      clientSecret: 'secret',
      orderToken: 'tok',
      amountTotal: 1999,
      currency: 'usd',
    };
    const createSession = jest.fn().mockResolvedValue(response);
    const service = { createSession } as unknown as CheckoutService;
    const controller = new CheckoutController(service);

    const dto: CreateCheckoutSessionDto = {
      ebookId: 'b9f1c1e2-0000-4000-8000-000000000000',
      storyVariables: { heroName: 'Alice' },
      buyerEmail: 'buyer@example.com',
    };

    await expect(controller.createSession(dto)).resolves.toEqual(response);
    expect(createSession).toHaveBeenCalledWith(dto);
  });
});
