import { Ebook, EbookVariable } from './ebook.entity';
import { Order, OrderStatus } from './order.entity';

describe('Order entity', () => {
  it('instantiates with all fields and a valid status enum value', () => {
    const order = new Order();
    order.orderToken = 'a'.repeat(32);
    order.buyerEmail = 'buyer@example.com';
    order.ebookId = '4f78cbed-ce0f-4759-b2b4-621c80754f9a';
    order.storyVariables = { protagonistName: 'Emma' };
    order.stripePaymentIntentId = 'pi_123';
    order.stripeChargeId = null;
    order.amountTotal = 1999;
    order.currency = 'usd';
    order.status = OrderStatus.PENDING_PAYMENT;
    order.downloadCount = 0;
    order.maxDownloads = 10;

    expect(order.status).toBe('pending_payment');
    expect(Object.values(OrderStatus)).toContain(order.status);
    expect(order.storyVariables.protagonistName).toBe('Emma');
  });

  it('exposes the five PRD-defined statuses', () => {
    expect(Object.values(OrderStatus)).toEqual([
      'pending_payment',
      'payment_confirmed',
      'pdf_processing',
      'pdf_ready',
      'pdf_failed',
    ]);
  });
});

describe('Ebook entity', () => {
  it('instantiates with variables typed as EbookVariable[]', () => {
    const variables: EbookVariable[] = [
      {
        key: 'protagonistName',
        label: 'Protagonist Name',
        placeholder: 'e.g. Emma',
        type: 'name',
        required: true,
        minLength: 2,
        maxLength: 50,
      },
    ];
    const ebook = new Ebook();
    ebook.slug = 'the-great-adventure';
    ebook.title = 'The Great Adventure';
    ebook.priceInCents = 1999;
    ebook.currency = 'usd';
    ebook.isActive = true;
    ebook.variables = variables;

    expect(ebook.variables).toHaveLength(1);
    expect(ebook.variables[0].key).toBe('protagonistName');
    expect(ebook.variables[0].required).toBe(true);
  });
});
