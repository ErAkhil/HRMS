import { Body, Controller, Get, Headers, HttpCode, HttpStatus, Param, Patch, Post, Req, UseGuards, type RawBodyRequest } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { BillingService } from './billing.service';
import { CreateOrderDto } from './dto/create-order.dto';
import { VerifyPaymentDto } from './dto/verify-payment.dto';
import { UpdateBillingDetailsDto } from './dto/update-billing-details.dto';
import { InvoiceService } from './invoice.service';

// No PlanGuard: every plan, Basic included, must be able to pay for a better one.
@Controller('billing')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('HR_ADMIN', 'SUPER_ADMIN')
export class BillingController {
  constructor(
    private readonly billing: BillingService,
    private readonly invoices: InvoiceService,
  ) {}

  @Get('status')
  status(@CurrentUser() user: JwtPayload) {
    return this.billing.status(user);
  }

  @Post('orders')
  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  createOrder(@Body() dto: CreateOrderDto, @CurrentUser() user: JwtPayload) {
    return this.billing.createOrder(dto, user);
  }

  @Post('verify')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { ttl: 60_000, limit: 20 } })
  verify(@Body() dto: VerifyPaymentDto, @CurrentUser() user: JwtPayload) {
    return this.billing.verify(dto, user);
  }

  @Get('details')
  details(@CurrentUser() user: JwtPayload) {
    return this.invoices.details(user);
  }

  @Patch('details')
  updateDetails(@Body() dto: UpdateBillingDetailsDto, @CurrentUser() user: JwtPayload) {
    return this.invoices.updateDetails(user, dto);
  }

  @Get('invoices/:paymentId')
  invoice(@Param('paymentId') paymentId: string, @CurrentUser() user: JwtPayload) {
    return this.invoices.forPayment(user, paymentId);
  }
}

/** Called by Razorpay, not a person: no sign-in, so the signature over the raw body is the only proof (see main.ts). */
@Controller('billing')
export class BillingWebhookController {
  constructor(private readonly billing: BillingService) {}

  @Post('webhook')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { ttl: 60_000, limit: 600 }, ip: { ttl: 60_000, limit: 600 } })
  webhook(@Req() req: RawBodyRequest<Request>, @Headers('x-razorpay-signature') signature?: string) {
    return this.billing.webhook(req.rawBody, signature);
  }
}
