import { Transform } from 'class-transformer';
import { IsString, IsNotEmpty, MaxLength, IsBoolean, IsOptional } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CreateChannelDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Channel name is required' })
  @MaxLength(100)
  name: string;

  @IsOptional()
  @IsBoolean()
  isPrivate?: boolean;
}
