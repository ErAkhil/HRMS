import { IsInt, IsOptional, IsString, Length, Matches, Max, MaxLength, Min } from 'class-validator';

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;

export class CreateCorrectionDto {
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'date must be YYYY-MM-DD' })
  date: string;

  @Matches(HHMM, { message: 'checkIn must be HH:MM (24-hour)' })
  checkIn: string;

  @Matches(HHMM, { message: 'checkOut must be HH:MM (24-hour)' })
  checkOut: string;

  @IsInt()
  @Min(0)
  @Max(600)
  breakMinutes: number;

  @IsString()
  @Length(5, 500)
  reason: string;
}

export class DecideCorrectionDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class OnDutyDto {
  @IsString()
  employeeId: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'date must be YYYY-MM-DD' })
  date: string;

  @IsString()
  @Length(3, 500)
  note: string;
}
