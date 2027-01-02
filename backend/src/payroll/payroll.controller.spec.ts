import { MIN_PLAN_KEY } from '../plan/plan.guard';
import { ROLES_KEY } from '../auth/decorators/roles.decorator';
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

describe('PayrollController filings', () => {
  it('lets only HR admins and super admins reach the filing files, challans and TDS returns, on PRO', () => {
    const routes = ['getEcr', 'getEsiFile', 'getPtFile', 'getTdsChallan', 'saveTdsChallan', 'removeTdsChallan', 'getTdsReturn', 'getTdsReturnFile'] as const;
    for (const name of routes) {
      const handler = Object.getOwnPropertyDescriptor(PayrollController.prototype, name)?.value as object;
      expect(Reflect.getMetadata(ROLES_KEY, handler)).toEqual(['HR_ADMIN', 'SUPER_ADMIN']);
      expect(planOf(name)).toBeUndefined();
    }
  });
});
