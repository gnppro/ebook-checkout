import { PdfVariablesService } from './pdf-variables.service';
import { Order } from '../common/entities/order.entity';
import { Ebook } from '../common/entities/ebook.entity';

describe('PdfVariablesService', () => {
  let service: PdfVariablesService;

  const ebook = {
    variables: [{ key: 'protagonistName' }, { key: 'city' }],
  } as Ebook;

  const order = {
    id: 'abcd1234-5678-90ef-ghij-klmnopqrstuv',
    buyerEmail: 'buyer@example.com',
    createdAt: new Date('2026-06-01T12:00:00Z'),
    storyVariables: { protagonistName: 'Alice', city: 'Paris' },
  } as unknown as Order;

  beforeEach(() => {
    service = new PdfVariablesService();
  });

  it('merges story variables with system variables', () => {
    const result = service.buildVariablesMap(order, ebook);

    expect(result).toEqual({
      protagonistName: 'Alice',
      city: 'Paris',
      purchaseDate: 'June 1, 2026',
      orderId: 'opqrstuv',
      buyerEmail: 'buyer@example.com',
    });
  });

  it('drops story variables not declared by the ebook', () => {
    const tampered = {
      ...order,
      storyVariables: { protagonistName: 'Alice', rogueKey: 'evil' },
    } as unknown as Order;

    const result = service.buildVariablesMap(tampered, ebook);

    expect(result.protagonistName).toBe('Alice');
    expect(result).not.toHaveProperty('rogueKey');
  });

  it('prevents story variables from overriding system variables', () => {
    const tampered = {
      ...order,
      storyVariables: { protagonistName: 'Alice' },
    } as unknown as Order;
    const ebookWithSystemKey = {
      variables: [{ key: 'protagonistName' }, { key: 'buyerEmail' }],
    } as Ebook;
    tampered.storyVariables.buyerEmail = 'spoofed@example.com';

    const result = service.buildVariablesMap(tampered, ebookWithSystemKey);

    expect(result.buyerEmail).toBe('buyer@example.com');
  });

  it('handles missing storyVariables gracefully', () => {
    const bare = { ...order, storyVariables: undefined } as unknown as Order;

    const result = service.buildVariablesMap(bare, ebook);

    expect(result.buyerEmail).toBe('buyer@example.com');
    expect(result.orderId).toBe('opqrstuv');
  });
});
