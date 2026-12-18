import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional, ValidateNested } from 'class-validator';

export class NotificationPreferencesDto {
  @IsOptional()
  @IsBoolean()
  pushEnabled?: boolean;

  @IsOptional()
  @IsBoolean()
  leaveApprovals?: boolean;

  @IsOptional()
  @IsBoolean()
  performanceReviews?: boolean;

  @IsOptional()
  @IsBoolean()
  taskAssignments?: boolean;

  @IsOptional()
  @IsBoolean()
  meetingReminders?: boolean;
}

export class PrivacyPreferencesDto {
  @IsOptional()
  @IsBoolean()
  showOnlineStatus?: boolean;

  @IsOptional()
  @IsBoolean()
  showInDirectory?: boolean;

  @IsOptional()
  @IsBoolean()
  allowHrAnalytics?: boolean;
}

export class UpdatePreferencesDto {
  @IsOptional()
  @IsIn(['daily', 'weekly', 'none'])
  emailDigest?: 'daily' | 'weekly' | 'none';

  @IsOptional()
  @ValidateNested()
  @Type(() => NotificationPreferencesDto)
  notifications?: NotificationPreferencesDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => PrivacyPreferencesDto)
  privacy?: PrivacyPreferencesDto;
}
