import { IsString, Length, Matches } from 'class-validator';

export class VerifyPaymentDto {
  @IsString()
  @Matches(/^order_[A-Za-z0-9]+$/)
  @Length(7, 64)
  orderId!: string;

  @IsString()
  @Matches(/^pay_[A-Za-z0-9]+$/)
  @Length(5, 64)
  paymentId!: string;

  @IsString()
  @Matches(/^[a-f0-9]+$/)
  @Length(64, 64)
  signature!: string;
}
