import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { AppendAiMessagesDto } from './ai-conversation.dto';

const errors = (body: object) => validateSync(plainToInstance(AppendAiMessagesDto, body)).length;

describe('AppendAiMessagesDto', () => {
  it('takes a question and its answer', () => {
    expect(errors({ messages: [{ role: 'user', content: 'Hi' }, { role: 'assistant', content: 'Hello' }] })).toBe(0);
  });

  it.each([
    ['no messages', {}],
    ['an empty list', { messages: [] }],
    ['something that is not a list', { messages: 'Hi' }],
    ['an unknown role', { messages: [{ role: 'system', content: 'Hi' }] }],
    ['a message without text', { messages: [{ role: 'user' }] }],
  ])('refuses %s', (_name, body) => {
    expect(errors(body)).toBeGreaterThan(0);
  });
});
