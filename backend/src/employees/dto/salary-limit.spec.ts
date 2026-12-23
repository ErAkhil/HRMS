import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateEmployeeDto } from './create-employee.dto';
import { UpdateEmployeeDto } from './update-employee.dto';

const salaryAccepted = async (dto: typeof CreateEmployeeDto | typeof UpdateEmployeeDto, salary: number) =>
  !(await validate(plainToInstance<object, object>(dto, { salary }))).some((e) => e.property === 'salary');

describe('salary limits', () => {
  it.each([CreateEmployeeDto, UpdateEmployeeDto])('match the column in %p', async (dto) => {
    expect(await salaryAccepted(dto, 0.01)).toBe(true);
    expect(await salaryAccepted(dto, 9_999_999_999.99)).toBe(true);
    for (const salary of [-1, 10_000_000_000, 1000.555]) expect(await salaryAccepted(dto, salary)).toBe(false);
  });

  it('allow 0 only when editing, for the first admin of a new company', async () => {
    expect(await salaryAccepted(CreateEmployeeDto, 0)).toBe(false);
    expect(await salaryAccepted(UpdateEmployeeDto, 0)).toBe(true);
  });
});
