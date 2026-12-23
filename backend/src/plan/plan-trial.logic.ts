import type { Plan } from '@prisma/client';
import type { MailContent } from '../mail/mail-layout';
import { planName } from './seat-limits.logic';

export const TRIAL_STATUS = 'trialing';
export const TRIAL_ENDED_STATUS = 'expired';
export const AFTER_TRIAL_PLAN: Plan = 'BASIC';
export const REMINDER_DAYS = 3;
export const REMINDER_EVENT = 'plan.trial_reminder';
export const ENDED_EVENT = 'plan.trial_ended';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * A company still on its trial plan drops to Basic. If someone changed the plan during the trial
 * (an upgrade agreed with sales, say), that choice stands and only the trial is closed.
 */
export function planAfterTrial(currentPlan: Plan, trialPlan: Plan): Plan {
  return currentPlan === trialPlan ? AFTER_TRIAL_PLAN : currentPlan;
}

export function daysLeft(end: Date, now: Date): number {
  return Math.max(0, Math.ceil((end.getTime() - now.getTime()) / DAY_MS));
}

export function reminderWindowEnd(now: Date): Date {
  return new Date(now.getTime() + REMINDER_DAYS * DAY_MS);
}

export function reminderMail(trialPlan: Plan, end: Date, now: Date, upgradeUrl: string): MailContent {
  const days = daysLeft(end, now);
  return {
    subject: `Your ${planName(trialPlan)} trial ends in ${days} day${days === 1 ? '' : 's'}`,
    paragraphs: [
      `Your free ${planName(trialPlan)} trial ends on ${end.toUTCString().slice(0, 16)}.`,
      `After that your company moves to the free Basic plan. Nothing is deleted and everyone keeps their login; features outside Basic are paused until you upgrade.`,
      'To keep every feature, choose a plan before the trial ends.',
    ],
    action: { label: 'See plans', url: upgradeUrl },
  };
}

export function endedMail(trialPlan: Plan, newPlan: Plan, upgradeUrl: string): MailContent {
  const kept = newPlan !== AFTER_TRIAL_PLAN;
  return {
    subject: `Your ${planName(trialPlan)} trial has ended`,
    paragraphs: kept
      ? [`Your free ${planName(trialPlan)} trial has ended. Your company stays on the ${planName(newPlan)} plan.`]
      : [
        `Your free ${planName(trialPlan)} trial has ended, and your company is now on the free Basic plan.`,
        'Your data is safe: nothing has been deleted and everyone can still sign in. Features outside Basic are paused, and come back as soon as you upgrade.',
      ],
    ...(kept ? {} : { action: { label: 'Upgrade', url: upgradeUrl } }),
  };
}
