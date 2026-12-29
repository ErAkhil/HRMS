import { IsIn } from 'class-validator';
import { BILLING_MONTHS, PAID_PLANS } from '../billing.logic';

export class CreateOrderDto {
  @IsIn(PAID_PLANS)
  plan!: string;

  @IsIn(BILLING_MONTHS)
  months!: number;
}
