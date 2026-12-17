import { IsBoolean } from 'class-validator';

export class ToggleRemindersDto {
  @IsBoolean()
  enabled: boolean;
}
