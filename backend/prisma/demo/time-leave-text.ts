import type { LeaveType } from "@prisma/client";

export const REASONS: Record<LeaveType, readonly string[]> = {
  ANNUAL: [
    "Family function in Jaipur", "Short trip to Manali with family", "Sister's wedding preparations", "Year-end vacation with family",
    "Visiting my parents in my hometown", "Personal work at the bank and the registry office", "Diwali at home with family",
    "Attending a cousin's wedding in Lucknow", "Long-planned trip to Kerala",
  ],
  SICK: [
    "Fever and body ache", "Migraine since morning", "Viral infection, the doctor advised two days of rest", "Food poisoning",
    "Recovering from a dental procedure", "Back pain, physiotherapy appointment", "Seasonal flu",
  ],
  CASUAL: [
    "Personal errand", "Parent-teacher meeting at my daughter's school", "Plumber and electrician visit at home", "Passport appointment",
    "Shifting to a new flat", "Driving licence renewal at the RTO",
  ],
  WORK_FROM_HOME: [
    "Internet technician visiting at home", "Waiting for a furniture delivery", "Slight cold, can work from home",
    "Car at the service centre", "Society maintenance work at home",
  ],
  RESTRICTED_HOLIDAY: ["Observing the festival with family", "Festival puja at home"],
  COMP_OFF: ["Comp off for the weekend release", "Using the day earned for Saturday's support shift", "Comp off for the year-end stock audit weekend"],
  UNPAID: ["Family emergency after my paid leave ran out", "Extra days for my brother's wedding"],
  OTHER: ["Bereavement leave", "Marriage leave", "Blood donation camp volunteer day"],
  MATERNITY: ["Maternity leave"],
  PATERNITY: ["Paternity leave for the birth of our child"],
};

export const REJECT_NOTES = [
  "Release week: please pick dates after the 15th.", "Two people from the team are already away then.",
  "Quarter-end close needs everyone in; happy to approve next week.", "Client demo scheduled that day, can we move it?",
  "Please plan this after the audit is done.",
];

export const APPROVE_NOTES = ["Enjoy!", "Approved, please share a handover note.", "Take care, get well soon.", null, null, null];

export const DELEGATION_NOTES = [
  "Covering my approvals while I'm on leave", "Please handle leave and timesheet approvals for my team",
  "Travelling for the client workshop, approvals go to you", "Away for the training programme",
];
