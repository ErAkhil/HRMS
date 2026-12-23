import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class MessagePageQueryDto {
  /** Id of the oldest message already loaded; returns the page before it. */
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  before?: string;
}
