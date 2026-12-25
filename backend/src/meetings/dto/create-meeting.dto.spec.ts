import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateMeetingDto } from './create-meeting.dto';

const base = { title: 'Sync', type: 'Team', date: '2026-01-05', time: '10:00', durationMins: 30, platform: 'Zoom', participantIds: ['e1'] };
const failing = async (extra: Record<string, unknown>) =>
  (await validate(plainToInstance(CreateMeetingDto, { ...base, ...extra }))).map((e) => e.property);

describe('CreateMeetingDto', () => {
  it('accepts a normal meeting and a full day', async () => {
    expect(await failing({})).toEqual([]);
    expect(await failing({ durationMins: '1440', meetingUrl: 'https://x.test/a', agenda: 'a'.repeat(5000) })).toEqual([]);
  });

  it.each([
    ['durationMins', 1441],
    ['durationMins', 2_000_000_000],
    ['title', 'a'.repeat(201)],
    ['type', 'a'.repeat(51)],
    ['platform', 'a'.repeat(51)],
    ['meetingUrl', 'a'.repeat(2001)],
    ['agenda', 'a'.repeat(5001)],
  ])('rejects %s that is too long or too large', async (field, value) => {
    expect(await failing({ [field]: value })).toEqual([field]);
  });

  it.each(['javascript:alert(1)', 'data:text/html,hi', 'ftp://x.test/a', 'zoom.us/j/1'])('refuses the link %s', async (meetingUrl) => {
    expect(await failing({ meetingUrl })).toEqual(['meetingUrl']);
  });

  it('drops an empty link and trims the title, refusing a blank one', async () => {
    expect(await failing({ meetingUrl: '  ' })).toEqual([]);
    expect(await failing({ title: '   ' })).toEqual(['title']);
  });
});
