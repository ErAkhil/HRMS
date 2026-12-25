import { MIN_PLAN_KEY } from '../plan/plan.guard';
import { PayrollController } from './payroll.controller';

const planOf = (name: keyof PayrollController) =>
  Reflect.getMetadata(MIN_PLAN_KEY, Object.getOwnPropertyDescriptor(PayrollController.prototype, name)?.value as object) as unknown;

describe('PayrollController plans', () => {
  it('keeps issued payslips readable on every plan, while running payroll needs PRO', () => {
    expect(planOf('getMyPayslips')).toBe('BASIC');
    expect(planOf('getPayslip')).toBe('BASIC');
    expect(planOf('runPayroll')).toBeUndefined();
    expect(Reflect.getMetadata(MIN_PLAN_KEY, PayrollController)).toBe('PRO');
  });
});
