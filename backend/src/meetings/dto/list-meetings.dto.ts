import { OmitType } from '@nestjs/swagger';
import { IsDateString, IsIn, IsOptional, ValidateIf } from 'class-validator';
import { PageQueryDto } from '../../common/dto/page-query.dto';
import { MEETING_TABS, type MeetingTab } from '../meetings.logic';

export class ListMeetingsDto extends OmitType(PageQueryDto, ['search'] as const) {
  @IsOptional()
  @IsIn(MEETING_TABS)
  when?: MeetingTab;
}

/** Meetings starting from `from` up to, but not including, `to`; with neither, today's. */
export class CountMeetingsDto {
  @ValidateIf((q: CountMeetingsDto) => q.from !== undefined || q.to !== undefined)
  @IsDateString()
  from?: string;

  @ValidateIf((q: CountMeetingsDto) => q.from !== undefined || q.to !== undefined)
  @IsDateString()
  to?: string;
}
