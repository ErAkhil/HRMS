import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';

export class ToggleActiveDto {
  /** The state wanted, not a flip: the page may be older than someone else's change. */
  @IsBoolean()
  isActive: boolean;

  /**
   * Only used when switching someone off: who their active reports move to. null leaves them without a manager;
   * left out, they go to the departing person's own manager when that person is active, else to nobody.
   */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  reassignTo?: string | null;
}
