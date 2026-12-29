import type { TicketCategory } from "@prisma/client";

export type AnnouncementCopy = {
  key: string; title: string; body: string; day: string; pinned?: boolean; requiresAck?: boolean; expires?: string; department?: number; byAdmin?: boolean; ackRate?: number;
};

export const ANNOUNCEMENTS: AnnouncementCopy[] = [
  { key: "payroll-calendar", title: "Payroll calendar: salary credit on the last working day", day: "2026-10-01", pinned: true,
    body: "Salaries are credited on the last working day of every month. Attendance and claims lock on the 25th, so please make sure corrections and reimbursements are submitted before then. Payslips appear on the Payroll page once the run is processed." },
  { key: "diwali", title: "Diwali celebrations on 30 October 🪔", day: "2026-10-20", expires: "2026-11-01",
    body: "Join us in the cafeteria from 3 pm for rangoli, sweets and the team quiz. Traditional wear is encouraged. Teams working with overseas clients, please plan cover with your manager." },
  { key: "conduct", title: "Code of conduct refresher", day: "2026-11-03", requiresAck: true, ackRate: 0.9, byAdmin: true,
    body: "We have refreshed our code of conduct with clearer sections on respectful communication, conflicts of interest and data privacy. Please read it on the Documents page and confirm below." },
  { key: "joiners", title: "Please welcome our new joiners", day: "2026-11-10",
    body: "A warm welcome to everyone who joined us this month. Managers have set up buddies for each new joiner; do say hello and help them settle in." },
  { key: "insurance", title: "Health insurance renewal: add your dependants by 15 January", day: "2026-12-01", requiresAck: true, ackRate: 0.75, expires: "2027-01-16",
    body: "Our group health policy renews on 1 February. Add or update your spouse, children and parents on your profile by 15 January. Changes after that wait until the next renewal." },
  { key: "leave-policy", title: "Updated leave policy for 2027", day: "2026-12-15", pinned: true, requiresAck: true, ackRate: 0.7,
    body: "From 1 January: casual leave rises to 10 days, up to 5 unused earned leave days carry forward, and comp-offs expire after 90 days. The full policy is on the Leave page. Please read and confirm." },
  { key: "christmas", title: "Office closed on 25 December 🎄", day: "2026-12-18", expires: "2026-12-26",
    body: "The office will be closed on Christmas Day. Support rotations are on the team calendar. Wishing you and your families a merry Christmas!" },
  { key: "townhall", title: "Year-end town hall on 31 December", day: "2026-12-22", expires: "2027-01-01", byAdmin: true,
    body: "Leadership will share the year in review, next year's plan and recognition awards at 4 pm on 31 December. Send your questions to HR in advance." },
  { key: "security", title: "IT security: turn on two-step sign-in", day: "2026-12-27", requiresAck: true, ackRate: 0.35,
    body: "Phishing attempts have increased over the holidays. Please never share your password or one-time codes, report suspicious mails to IT, and confirm you have read this notice." },
  { key: "dept-q4", title: "Q4 priorities for the team", day: "2026-10-07", department: 0,
    body: "Our focus this quarter: close the open commitments, keep response times under one day and finish the certification plan. Your manager will go through the details in the weekly sync." },
  { key: "dept-offsite", title: "Team offsite on 12 December", day: "2026-11-25", department: 1, expires: "2026-12-13",
    body: "We're heading out for a day of planning and team activities. Transport leaves the office at 8:30 am. Please confirm dietary needs with HR." },
];

export type TicketCopy = { category: TicketCategory; subject: string; description: string; replies: string[]; note?: string };

export const TICKETS: TicketCopy[] = [
  { category: "PAYROLL", subject: "Overtime missing from November payslip", description: "I worked two Saturdays in November but the payslip doesn't show the extra pay. Could you check?",
    replies: ["Thanks for flagging. I'm checking the attendance records for those days.", "Found it: the Saturdays were logged after the payroll lock. It will be added to December's pay.", "Great, thank you!"], note: "Late attendance entries; add as arrears in December." },
  { category: "PAYROLL", subject: "Need salary certificate for a home loan", description: "My bank needs a salary certificate for the last three months. Please share one on letterhead.",
    replies: ["Sure. I've issued it from the Documents page, you can download it now.", "Received, thanks a lot!"] },
  { category: "PAYROLL", subject: "TDS deduction looks higher this month", description: "My tax deduction went up by almost ₹3,000 compared to last month. Was my declaration not considered?",
    replies: ["Your investment proofs are pending verification, so the full tax was applied. Please upload the 80C proofs.", "Uploaded them now."], note: "Recalculate after proof verification." },
  { category: "LEAVE", subject: "Leave balance shows wrong earned leave", description: "My earned leave balance shows 6 days, but I think it should be 8 after the carry forward.",
    replies: ["Checking the accrual history for you.", "The carry forward is applied on 1 January, so the balance will update then."] },
  { category: "LEAVE", subject: "Can I apply for leave on a half day?", description: "I need the afternoon off next Friday. Is half-day leave allowed for casual leave?",
    replies: ["Yes, choose the half-day option and the afternoon period when applying.", "Done, thanks!"] },
  { category: "LEAVE", subject: "Maternity leave documents", description: "What documents do I need to submit for maternity leave starting in February?",
    replies: ["Please upload the doctor's certificate with the expected date. I'll share the checklist by mail."] },
  { category: "ATTENDANCE", subject: "Clock-in failed due to location error", description: "The app couldn't get my location this morning, so I couldn't clock in. I was in the office from 9:30.",
    replies: ["Please raise an attendance correction for today with the right times and I'll approve it.", "Submitted the correction."] },
  { category: "ATTENDANCE", subject: "Marked absent while on client visit", description: "I was at the client site all day on Tuesday but the system marked me absent.",
    replies: ["I've marked the day as on duty. You should see it on your attendance page now."] },
  { category: "IT", subject: "Laptop running very slow", description: "My laptop takes ten minutes to boot and freezes on video calls. Can IT take a look?",
    replies: ["IT will pick it up from your desk at 2 pm and give you a spare meanwhile.", "Thanks, the spare works fine."], note: "Battery and SSD replacement under warranty." },
  { category: "IT", subject: "VPN access for remote work", description: "I need VPN access to reach the staging servers while working from home.",
    replies: ["Approved by your manager. Credentials have been mailed to you.", "Working now, thanks!"] },
  { category: "IT", subject: "Request for a second monitor", description: "Could I get a second monitor? I work with large spreadsheets all day.",
    replies: ["Added to this month's purchase list. Expected in two weeks."] },
  { category: "POLICY", subject: "Work from home policy clarification", description: "How many work from home days are allowed per week, and do they need manager approval?",
    replies: ["Up to two days a week with your manager's approval. The policy is on the Documents page."] },
  { category: "POLICY", subject: "Notice period during probation", description: "What is the notice period if someone resigns during probation?",
    replies: ["It's 15 days during probation and 60 days after confirmation."] },
  { category: "DOCUMENTS", subject: "Update my address on records", description: "I moved last month. Please update my address so the Form 16 goes to the right place.",
    replies: ["Please upload a proof of address on the Documents page and I'll update it.", "Uploaded the rent agreement."] },
  { category: "DOCUMENTS", subject: "Experience letter for previous role change", description: "I need a letter confirming my change of role in September for a visa application.",
    replies: ["Drafting it now, you'll have it by tomorrow."] },
  { category: "OTHER", subject: "Parking slot request", description: "Could I be added to the parking allocation? I've started driving to work.",
    replies: ["You're on the waitlist; we expect slots to free up next month."] },
  { category: "OTHER", subject: "Cafeteria food quality", description: "The lunch quality has dropped over the last two weeks. Several of us have noticed.",
    replies: ["Thanks for the feedback. We've raised it with the vendor and will review in a week."], note: "Vendor review meeting scheduled." },
];

export type AiCopy = { title: string; turns: [string, string][] };

export const AI_CHATS: AiCopy[] = [
  { title: "Leave balance and planning", turns: [
    ["How many casual leaves do I have left this year?", "You can see your exact balance on the Leave page. Casual leave resets on 1 January, so any unused days this year will lapse unless your company policy allows carry forward. Earned leave is the one that usually carries forward."],
    ["Can I take leave between Christmas and New Year?", "Yes. Apply from the Leave page and pick the dates; weekends and company holidays inside the range aren't counted. Your manager gets the request for approval right away."]] },
  { title: "Understanding my payslip", turns: [
    ["Why is my net pay lower than last month?", "The usual reasons are a higher TDS deduction, unpaid leave or a change in allowances. Open the payslip on the Payroll page to compare earnings and deductions line by line. If something still looks wrong, raise a Payroll ticket in the Helpdesk."],
    ["What is the PF deduction based on?", "Provident fund is 12% of your PF wage: basic pay, capped at 15,000 a month unless the company pays PF on the full basic. The company adds 12% too (part of it goes to your pension, EPS). Your share is under deductions on every payslip; the company's share is under employer costs."]] },
  { title: "Team attendance summary", turns: [
    ["Who in my team was late most often this month?", "The Attendance reports page lists late arrivals per person for any date range. Filter by your team and this month to see the counts and the days."],
    ["How do I approve an attendance correction?", "Go to Attendance, then Corrections. Pending requests from your team appear there; open one, check the times and approve or reject it with a note."]] },
  { title: "Drafting a job description", turns: [
    ["Write a short job description for a senior backend engineer.", "Senior Backend Engineer\n\nYou will design and build reliable APIs, own services end to end and mentor other engineers.\n\nWhat you bring:\n- 5+ years building production services in Node.js or Java\n- Strong SQL and data modelling skills\n- Experience with cloud deployments and monitoring\n- Clear written communication"],
    ["Make it a bit more friendly.", "Senior Backend Engineer\n\nLove building things that just work? Join us to design APIs used by thousands of people every day, shape how we build, and help teammates grow.\n\nYou'll enjoy this role if you have 5+ years with Node.js or Java, enjoy SQL, and like explaining your ideas clearly."]] },
  { title: "Onboarding checklist", turns: [
    ["What should I prepare before a new hire joins on Monday?", "A good checklist: laptop and accounts ready, a buddy assigned, the first week's meetings booked, and the onboarding tasks created on the Onboarding page so HR and IT can tick them off."]] },
  { title: "Holiday calendar", turns: [
    ["What are the upcoming company holidays?", "The Holidays tab on the Leave page shows the full calendar, including optional holidays you can choose. New Year's Day and Republic Day are the next ones."]] },
];
