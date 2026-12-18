import { IsBoolean } from 'class-validator';

export class ToggleOnboardingTaskDto {
  @IsBoolean()
  done: boolean;
}
