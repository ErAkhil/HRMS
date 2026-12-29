import { IsBoolean, IsInt, IsOptional, Matches, Max, Min } from 'class-validator';

export class UpdatePayrollSettingsDto {
  @IsOptional()
  @IsBoolean()
  pfFullBasic?: boolean;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  pfWageCeiling?: number;

  @IsOptional()
  @IsBoolean()
  esiEnabled?: boolean;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  esiWageCeiling?: number;

  /** null goes back to the default structure (basic = gross / 1.5). The labour codes need at least 50. */
  @IsOptional()
  @IsInt()
  @Min(50)
  @Max(90)
  basicPercent?: number | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  hraPercent?: number;

  @IsOptional()
  @Matches(/^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, { message: 'regimeCutoff must be a day written MM-DD' })
  regimeCutoff?: string;
}
