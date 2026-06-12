import { Test } from '@nestjs/testing';
import { OrderStatus } from '../common/entities/order.entity';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';

describe('OrdersController', () => {
  let controller: OrdersController;

  const ordersService = {
    getOrderByToken: jest.fn(),
    initiateDownload: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const moduleRef = await Test.createTestingModule({
      controllers: [OrdersController],
      providers: [{ provide: OrdersService, useValue: ordersService }],
    }).compile();

    controller = moduleRef.get(OrdersController);
  });

  it('GET /orders/:orderToken returns the order DTO', async () => {
    const dto = { status: OrderStatus.PDF_READY, ebookTitle: 'My Ebook' };
    ordersService.getOrderByToken.mockResolvedValue(dto);

    await expect(controller.getOrder('token123')).resolves.toBe(dto);
    expect(ordersService.getOrderByToken).toHaveBeenCalledWith('token123');
  });

  it('GET /download/:orderToken returns the redirect URL', async () => {
    ordersService.initiateDownload.mockResolvedValue(
      'https://storage.example.com/signed-url',
    );

    await expect(controller.download('token123')).resolves.toEqual({
      url: 'https://storage.example.com/signed-url',
    });
    expect(ordersService.initiateDownload).toHaveBeenCalledWith('token123');
  });
});
