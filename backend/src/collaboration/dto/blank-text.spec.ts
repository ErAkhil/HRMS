import 'reflect-metadata';
import { plainToInstance, type ClassConstructor } from 'class-transformer';
import { validate } from 'class-validator';
import { SendDmDto } from '../../dm/dto/send-dm.dto';
import { CreateProjectDto } from '../../tasks/dto/create-project.dto';
import { CreateTaskDto } from '../../tasks/dto/create-task.dto';
import { UpdateTaskDto } from '../../tasks/dto/update-task.dto';
import { SendMessageDto } from './send-message.dto';
import { CreateChannelDto } from './create-channel.dto';
import { RaiseTicketDto, TicketCommentDto } from '../../helpdesk/dto/ticket.dto';
import { SaveAssetDto } from '../../assets/dto/asset.dto';
import { UploadDocumentDto } from '../../documents/dto/upload-document.dto';
import { LetterTemplateDto } from '../../documents/dto/letter-template.dto';
import { SaveAnnouncementDto } from '../../announcements/dto/announcement.dto';
import { GiveKudosDto } from '../../recognition/dto/recognition.dto';

async function check(type: ClassConstructor<object>, body: object) {
  const dto = plainToInstance(type, body);
  return { dto, failing: (await validate(dto)).map((e) => e.property) };
}

describe('text made only of spaces', () => {
  it.each([
    [SendMessageDto, { channelId: 'c1' }, 'content'],
    [SendDmDto, { conversationId: 'd1' }, 'content'],
    [CreateTaskDto, {}, 'title'],
    [UpdateTaskDto, {}, 'title'],
    [CreateProjectDto, {}, 'name'],
    [CreateChannelDto, {}, 'name'],
    [TicketCommentDto, {}, 'body'],
    [SaveAssetDto, { tag: 'LT-1', category: 'LAPTOP' }, 'name'],
    [SaveAssetDto, { name: 'Laptop', category: 'LAPTOP' }, 'tag'],
    [UploadDocumentDto, { category: 'OTHER', fileName: 'a.pdf', mimeType: 'application/pdf', dataBase64: 'eA==' }, 'name'],
    [LetterTemplateDto, { kind: 'OFFER', body: 'Dear {{name}}' }, 'name'],
    [SaveAnnouncementDto, { title: 'Policy' }, 'body'],
  ] as [ClassConstructor<object>, object, string][])('is refused by %p', async (type, rest, field) => {
    expect((await check(type, { ...rest, [field]: '  \n ' })).failing).toEqual([field]);
    const { dto, failing } = await check(type, { ...rest, [field]: ' hi ' });
    expect(failing).toEqual([]);
    expect(dto).toMatchObject({ [field]: 'hi' });
  });
});

describe('text that is too short once trimmed', () => {
  it.each([
    [RaiseTicketDto, { category: 'IT', description: 'Laptop broken' }, 'subject', '   ab   '],
    [RaiseTicketDto, { category: 'IT', subject: 'Laptop' }, 'description', '  abc  '],
    [GiveKudosDto, { toId: 'e2', badge: 'TEAM_PLAYER' }, 'message', '      '],
    [SaveAnnouncementDto, { body: 'Text' }, 'title', '   ab   '],
  ] as [ClassConstructor<object>, object, string, string][])('is refused by %p', async (type, rest, field, value) => {
    expect((await check(type, { ...rest, [field]: value })).failing).toEqual([field]);
  });
});
