import { IsEnum, IsIn, IsOptional } from 'class-validator';
import { LeaveStatus, LeaveType } from '@prisma/client';
import { PageQueryDto } from '../../common/dto/page-query.dto';

export class LeaveRequestsQueryDto extends PageQueryDto {
  /** "mine" is the caller's own requests; "approvals" is what they decide, decided or can see as the manager. */
  @IsOptional()
  @IsIn(['mine', 'approvals'])
  scope?: 'mine' | 'approvals';

  @IsOptional()
  @IsIn(['All', ...Object.values(LeaveStatus)])
  status?: LeaveStatus | 'All';

  /** "open" is pending or approved leave that hasn't ended; "history" is the rest. */
  @IsOptional()
  @IsIn(['open', 'history'])
  view?: 'open' | 'history';

  @IsOptional()
  @IsEnum(LeaveType)
  leaveType?: LeaveType;
}
