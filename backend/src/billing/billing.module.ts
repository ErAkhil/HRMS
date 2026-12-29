import { Module } from '@nestjs/common';
import { EventsModule } from '../events/events.module';
import { BillingController, BillingWebhookController } from './billing.controller';
import { BillingService } from './billing.service';
import { BillingApplyService } from './billing-apply.service';
import { RazorpayClient } from './razorpay.client';
import { BillingExpiryService } from './billing-expiry.service';

@Module({
  imports: [EventsModule],
  controllers: [BillingController, BillingWebhookController],
  providers: [BillingService, BillingApplyService, BillingExpiryService, RazorpayClient],
})
export class BillingModule {}
