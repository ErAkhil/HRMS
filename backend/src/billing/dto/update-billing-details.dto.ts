import { IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { Transform } from 'class-transformer';
import { GSTIN_RE, STATE_CODES } from '../invoice.logic';

const blankToNull = (upper = false) => Transform(({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const v = value.trim();
  return (upper ? v.toUpperCase() : v) || null;
});

/** Left out keeps the value; null or "" clears it. */
export class UpdateBillingDetailsDto {
  @IsOptional()
  @blankToNull()
  @IsString()
  @MaxLength(200)
  billingName?: string | null;

  @IsOptional()
  @blankToNull()
  @IsString()
  @MaxLength(500)
  billingAddress?: string | null;

  @IsOptional()
  @blankToNull(true)
  @IsString()
  @Matches(GSTIN_RE, { message: 'GSTIN must look like 29ABCDE1234F1Z5' })
  gstin?: string | null;

  @IsOptional()
  @blankToNull()
  @IsIn(STATE_CODES, { message: 'Choose a state from the list' })
  billingStateCode?: string | null;
}
