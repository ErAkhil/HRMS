import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateProjectDto } from './create-project.dto';
import { CreateTaskDto } from './create-task.dto';
import { UpdateProjectDto } from './update-project.dto';
import { UpdateTaskDto } from './update-task.dto';

const errors = async <T extends object>(cls: new () => T, body: object) => (await validate(plainToInstance(cls, body))).map((e) => e.property);

describe('task and project text limits', () => {
  it('caps task titles at 200 and descriptions at 5000 characters', async () => {
    expect(await errors(CreateTaskDto, { title: 'x'.repeat(200), description: 'x'.repeat(5000) })).toEqual([]);
    expect(await errors(CreateTaskDto, { title: 'x'.repeat(201), description: 'x'.repeat(5001) })).toEqual(['title', 'description']);
    expect(await errors(UpdateTaskDto, { title: 'x'.repeat(201), description: 'x'.repeat(5001) })).toEqual(['title', 'description']);
  });

  it('caps project names at 200 and descriptions at 5000 characters', async () => {
    expect(await errors(CreateProjectDto, { name: 'Launch', description: 'x'.repeat(5000) })).toEqual([]);
    expect(await errors(CreateProjectDto, { name: 'x'.repeat(201), description: 'x'.repeat(5001) })).toEqual(['name', 'description']);
    expect(await errors(UpdateProjectDto, { name: 'x'.repeat(201), description: 'x'.repeat(5001) })).toEqual(['name', 'description']);
  });
});
