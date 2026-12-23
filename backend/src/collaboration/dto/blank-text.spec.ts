import 'reflect-metadata';
import { plainToInstance, type ClassConstructor } from 'class-transformer';
import { validate } from 'class-validator';
import { SendDmDto } from '../../dm/dto/send-dm.dto';
import { CreateProjectDto } from '../../tasks/dto/create-project.dto';
import { CreateTaskDto } from '../../tasks/dto/create-task.dto';
import { UpdateTaskDto } from '../../tasks/dto/update-task.dto';
import { SendMessageDto } from './send-message.dto';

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
  ] as [ClassConstructor<object>, object, string][])('is refused by %p', async (type, rest, field) => {
    expect((await check(type, { ...rest, [field]: '  \n ' })).failing).toEqual([field]);
    const { dto, failing } = await check(type, { ...rest, [field]: ' hi ' });
    expect(failing).toEqual([]);
    expect(dto).toMatchObject({ [field]: 'hi' });
  });
});
