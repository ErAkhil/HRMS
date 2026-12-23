import 'reflect-metadata';
import { MIN_PLAN_KEY } from '../plan/plan.guard';
import { ROLES_KEY } from '../auth/decorators/roles.decorator';
import { TimesheetsController } from './timesheets.controller';
import { TimesheetsModule } from './timesheets.module';

const rolesOf = (method: keyof TimesheetsController) =>
  Reflect.getMetadata(ROLES_KEY, (TimesheetsController.prototype as unknown as Record<string, object>)[method]) as string[] | undefined;

describe('TimesheetsController', () => {
  it('is a PRO feature', () => {
    expect(Reflect.getMetadata(MIN_PLAN_KEY, TimesheetsController)).toBe('PRO');
    expect(TimesheetsModule).toBeDefined();
  });

  it.each(['list', 'report', 'approve', 'reject'] as const)('keeps %s to managers and HR', (method) => {
    expect(rolesOf(method)).toEqual(['SUPER_ADMIN', 'HR_ADMIN', 'MANAGER']);
  });

  it.each(['myWeek', 'saveWeek', 'submit', 'addEntry', 'updateEntry', 'deleteEntry', 'view'] as const)('lets anyone call %s for their own data', (method) => {
    expect(rolesOf(method)).toBeUndefined();
  });
});
