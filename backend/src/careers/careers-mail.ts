import type { MailContent } from '../mail/mail-layout';
import { areaLabel, firstName } from './careers.logic';

export interface IntroductionMailData {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  area: string;
  roleTitle: string | null;
  experienceYears: number | null;
  location: string | null;
  linkedinUrl: string | null;
  portfolioUrl: string | null;
  intro: string;
}

function interestLine(data: IntroductionMailData) {
  const area = areaLabel(data.area);
  return data.roleTitle ? `${data.roleTitle} (${area})` : area;
}

export function applicantGreeting(data: IntroductionMailData, appUrl: string): MailContent {
  return {
    subject: `Thank you for introducing yourself, ${firstName(data.name)}`,
    paragraphs: [
      `Hi ${firstName(data.name)},`,
      'Thank you for taking the time to introduce yourself to the Monja team. We read every introduction ourselves, and we are genuinely glad you reached out.',
      `Here is what we received: your interest in ${interestLine(data)}${data.location ? `, based in ${data.location}` : ''}.`,
      'We are growing our team step by step. There is no open role that matches right now, so we will keep your introduction on file and get in touch when a role that fits you opens up.',
      'In the meantime, you are welcome to learn more about how we work and what we are building. You do not need to reply to this email.',
      'Warm regards,',
      'The Monja team',
    ],
    action: { label: 'Learn about Monja', url: `${appUrl}/about` },
    footnote: `You received this because you submitted an introduction on ${appUrl}/careers. If that was not you, you can ignore this email.`,
  };
}

export function teamNotification(data: IntroductionMailData, appUrl: string): MailContent {
  const line = (label: string, value: string | number | null) => `${label}: ${value === null || value === '' ? '—' : value}`;
  return {
    subject: `[Talent] ${data.name} — ${interestLine(data)}`,
    paragraphs: [
      'A new introduction arrived from the careers page.',
      line('Name', data.name),
      line('Email', data.email),
      line('Phone', data.phone),
      line('Area', areaLabel(data.area)),
      line('Role they would like', data.roleTitle),
      line('Years of experience', data.experienceYears),
      line('Location', data.location),
      line('LinkedIn', data.linkedinUrl),
      line('Portfolio / GitHub', data.portfolioUrl),
      data.intro,
    ],
    action: { label: 'Open in the portal', url: `${appUrl}/admin/talent?id=${encodeURIComponent(data.id)}` },
  };
}
