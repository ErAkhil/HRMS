import { GUARDS_METADATA } from '@nestjs/common/constants';
import type { Type } from '@nestjs/common';
import type { Plan } from '@prisma/client';
import { AiContextController } from '../ai-context/ai-context.controller';
import { AiConversationsController } from '../ai-conversations/ai-conversations.controller';
import { CollaborationController } from '../collaboration/collaboration.controller';
import { DmController } from '../dm/dm.controller';
import { OnboardingController } from '../onboarding/onboarding.controller';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { LearningController } from '../learning/learning.controller';
import { MeetingsController } from '../meetings/meetings.controller';
import { PayrollController } from '../payroll/payroll.controller';
import { PerformanceController } from '../performance/performance.controller';
import { RecruitmentController } from '../recruitment/recruitment.controller';
import { ReimbursementsController } from '../reimbursements/reimbursements.controller';
import { ReportsController } from '../reports/reports.controller';
import { TasksController } from '../tasks/tasks.controller';
import { AssetsController } from '../assets/assets.controller';
import { DocumentsController } from '../documents/documents.controller';
import { LettersController } from '../documents/letters.controller';
import { HelpdeskController } from '../helpdesk/helpdesk.controller';
import { RecognitionController } from '../recognition/recognition.controller';
import { SurveysController } from '../recognition/surveys.controller';
import { TimesheetsController } from '../timesheets/timesheets.controller';
import { TaxController } from '../tax/tax.controller';
import { MIN_PLAN_KEY, PlanGuard } from './plan.guard';

type Expected = { controller: Type<unknown>; base?: Plan; overrides?: Record<string, Plan> };

// Mirrors minPlan in frontend/src/components/layout/sidebar/data/index.ts.
const LIMITS: Expected[] = [
  { controller: PayrollController, base: 'PRO', overrides: { getInsights: 'PRO_PLUS', getMyPayslips: 'BASIC', getPayslip: 'BASIC' } },
  { controller: ReimbursementsController, base: 'PRO' },
  { controller: TasksController, base: 'PRO' },
  { controller: PerformanceController, base: 'PRO', overrides: { getAnalytics: 'PRO_PLUS' } },
  { controller: RecruitmentController, base: 'PRO_PLUS' },
  { controller: LearningController, base: 'PRO_PLUS' },
  { controller: ReportsController, overrides: { getReportsData: 'PRO_PLUS', getAnalytics: 'PRO_PLUS' } },
  { controller: MeetingsController, base: 'PRO_MAX' },
  { controller: CollaborationController, base: 'PRO_MAX' },
  { controller: DmController, base: 'PRO_MAX' },
  { controller: OnboardingController, base: 'PRO_MAX', overrides: { reminderSettings: 'BASIC', toggleReminders: 'BASIC' } },
  { controller: AiConversationsController, base: 'PRO_MAX' },
  { controller: AiContextController, overrides: { getContext: 'PRO_MAX' } },
  { controller: DocumentsController, base: 'PRO' },
  { controller: LettersController, base: 'PRO' },
  { controller: HelpdeskController, base: 'PRO' },
  { controller: AssetsController, base: 'PRO_PLUS' },
  { controller: RecognitionController, base: 'PRO' },
  { controller: SurveysController, base: 'PRO' },
  { controller: TimesheetsController, base: 'PRO' },
  { controller: TaxController, base: 'PRO' },
];

const metadata = (key: string, target: object): unknown => Reflect.getMetadata(key, target);

describe.each(LIMITS.map((l) => [l.controller.name, l] as const))('%s', (_name, { controller, base, overrides = {} }) => {
  it('resolves the user before checking the plan', () => {
    const guards = metadata(GUARDS_METADATA, controller) as unknown[];
    expect(guards).toContain(PlanGuard);
    expect(guards.indexOf(JwtAuthGuard)).toBeLessThan(guards.indexOf(PlanGuard));
  });

  it('requires the plan the menu asks for', () => {
    expect(metadata(MIN_PLAN_KEY, controller)).toBe(base);
    const proto = controller.prototype as Record<string, object>;
    const found = Object.fromEntries(
      Object.getOwnPropertyNames(proto)
        .filter((name) => name !== 'constructor')
        .map((name) => [name, metadata(MIN_PLAN_KEY, proto[name])] as const)
        .filter(([, plan]) => plan !== undefined),
    );
    expect(found).toEqual(overrides);
  });
});
