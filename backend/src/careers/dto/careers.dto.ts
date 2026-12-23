import { Transform, Type } from 'class-transformer';
import {
  Equals, IsBoolean, IsEmail, IsIn, IsInt, IsOptional, IsString, IsUrl, Length, Max, MaxLength, Min, MinLength,
} from 'class-validator';
import { PageQueryDto } from '../../common/dto/page-query.dto';
import { INTRO_MAX, INTRO_MIN, TALENT_AREAS, TALENT_STATUSES } from '../careers.logic';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const trimOrDrop = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const t = value.trim();
  return t === '' ? undefined : t;
};
const URL_RULES = { protocols: ['http', 'https'], require_protocol: true };

export class CreateIntroductionDto {
  @Transform(trim)
  @IsString()
  @Length(2, 100)
  name: string;

  @Transform(trim)
  @IsEmail()
  @MaxLength(200)
  email: string;

  @IsOptional()
  @Transform(trimOrDrop)
  @IsString()
  @MaxLength(30)
  phone?: string;

  @IsIn(TALENT_AREAS)
  area: string;

  @IsOptional()
  @Transform(trimOrDrop)
  @IsString()
  @MaxLength(100)
  roleTitle?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(60)
  experienceYears?: number;

  @IsOptional()
  @Transform(trimOrDrop)
  @IsString()
  @MaxLength(100)
  location?: string;

  @IsOptional()
  @Transform(trimOrDrop)
  @IsUrl(URL_RULES)
  @MaxLength(300)
  linkedinUrl?: string;

  @IsOptional()
  @Transform(trimOrDrop)
  @IsUrl(URL_RULES)
  @MaxLength(300)
  portfolioUrl?: string;

  @Transform(trim)
  @IsString()
  @MinLength(INTRO_MIN)
  @MaxLength(INTRO_MAX)
  intro: string;

  @IsBoolean()
  @Equals(true, { message: 'Consent is required' })
  consent: boolean;

  /** Honeypot: hidden from people, so anything here came from a bot. */
  @IsOptional()
  @IsString()
  @MaxLength(500)
  website?: string;
}

export class ListIntroductionsDto extends PageQueryDto {
  @IsOptional()
  @Transform(trimOrDrop)
  @IsIn(TALENT_STATUSES)
  status?: string;

  @IsOptional()
  @Transform(trimOrDrop)
  @IsIn(TALENT_AREAS)
  area?: string;
}

export class UpdateIntroductionDto {
  @IsOptional()
  @IsIn(TALENT_STATUSES)
  status?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;
}
