import { Controller, Get, Param, Redirect } from '@nestjs/common';
import { OrdersService } from './orders.service';
import { OrderDto } from './dto/order.dto';

@Controller()
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Get('orders/:orderToken')
  getOrder(@Param('orderToken') orderToken: string): Promise<OrderDto> {
    return this.ordersService.getOrderByToken(orderToken);
  }

  @Get('download/:orderToken')
  @Redirect()
  async download(
    @Param('orderToken') orderToken: string,
  ): Promise<{ url: string }> {
    const url = await this.ordersService.initiateDownload(orderToken);
    return { url };
  }
}
