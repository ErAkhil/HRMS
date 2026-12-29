import type { Prisma } from "@prisma/client";
import { addDays, at, demoId, rng, weekday, type Ctx, type Emp, type Org } from "./context";
import { clock, hrDesk, insertAll, joinedBy, reportsOf, storyDays, type Rng, type Tally } from "./comms-util";

type Draft = {
  key: string; title: string; type: string; day: string; time: string; mins: number; platform: string; agenda: string;
  creator: Emp; people: Emp[];
};

function linkFor(r: Rng, platform: string) {
  const letters = (n: number) => Array.from({ length: n }, () => String.fromCharCode(97 + r.int(0, 25))).join("");
  if (platform === "Zoom") return `https://zoom.us/j/${r.int(81000, 99999)}${r.int(10000, 99999)}`;
  if (platform === "Google Meet") return `https://meet.google.com/${letters(3)}-${letters(4)}-${letters(3)}`;
  if (platform === "Microsoft Teams") return `https://teams.microsoft.com/l/meetup-join/19%3ameeting_${letters(24)}%40thread.v2/0`;
  return null;
}

/** Meetings due after this day were booked on it, so creation times don't depend on when the fill runs. */
const BOOKED_BY = "2026-12-28";

const firstWorkdayOfMonth = (days: string[]) => [...new Set(days.map((d) => d.slice(0, 7)))].map((month) => days.find((d) => d.startsWith(month)) as string);

/** Past, live and upcoming meetings, booked so nobody is in two meetings at once, as the app enforces. */
export async function fillMeetings(ctx: Ctx, org: Org, tally: Tally) {
  const r = rng(`comms-meetings-${org.id}`);
  const days = storyDays(org);
  const busy = new Map<string, [number, number][]>();
  const meetings: Prisma.MeetingCreateManyInput[] = [];
  const people: Prisma.MeetingParticipantCreateManyInput[] = [];
  const hr = hrDesk(org);

  const book = (d: Draft) => {
    const start = at(d.day, d.time).getTime();
    const end = start + d.mins * 60_000;
    const attendees = d.people.filter((e) => joinedBy(e, d.day));
    if (!attendees.length) return;
    if (attendees.some((e) => (busy.get(e.id) ?? []).some(([s, f]) => s < end && start < f))) return;
    for (const e of attendees) busy.set(e.id, [...(busy.get(e.id) ?? []), [start, end]]);
    const id = demoId("meet", org.slug, d.key);
    meetings.push({
      id, orgId: org.id, title: d.title, type: d.type, scheduledAt: new Date(start), durationMins: d.mins, platform: d.platform,
      meetingUrl: linkFor(r, d.platform), agenda: d.agenda, createdById: d.creator.userId, createdAt: new Date(Math.min(at(addDays(d.day, -r.int(1, 6)), "10:00").getTime(), at(BOOKED_BY, "10:00").getTime())),
    });
    for (const e of attendees) people.push({ id: demoId("mp", id, e.id), meetingId: id, employeeId: e.id });
  };

  for (const day of firstWorkdayOfMonth(days)) {
    book({
      key: `allhands-${day}`, title: `All-Hands: ${new Date(`${day}T00:00:00Z`).toLocaleString("en-IN", { month: "long", timeZone: "UTC" })} update`, type: "All-Hands",
      day, time: "16:00", mins: 60, platform: "Google Meet", creator: org.admin, people: org.employees,
      agenda: "1. Business update from leadership\n2. New joiners and work anniversaries\n3. HR and policy updates\n4. Open Q&A",
    });
  }

  org.managers.forEach((manager, m) => {
    const team = reportsOf(org, manager);
    if (!team.length) return;
    for (const day of days.filter((d) => weekday(d) === 1)) {
      book({
        key: `sync-${manager.id}-${day}`, title: `${manager.departmentName ?? manager.firstName + "'s team"} weekly sync`, type: "Team", day,
        time: clock(11 * 60 + m * 30), mins: 30, platform: "Zoom", creator: manager, people: [manager, ...team],
        agenda: "1. Last week's wins\n2. Blockers\n3. Plan for this week\n4. Leave and cover",
      });
    }
    team.forEach((report, i) => {
      days.filter((d) => [3, 4].includes(weekday(d))).filter((_, k) => k % 4 === i % 4).forEach((day) => {
        book({
          key: `oneonone-${report.id}-${day}`, title: `1:1 ${manager.firstName} / ${report.firstName}`, type: "1:1", day,
          time: clock(14 * 60 + (i % 6) * 30), mins: 30, platform: r.chance(0.5) ? "Google Meet" : "Microsoft Teams", creator: manager, people: [manager, report],
          agenda: "Goals progress, feedback both ways, support needed.",
        });
      });
      if (r.chance(0.6)) {
        const day = r.pick(days.filter((d) => d >= "2026-12-07" && d <= "2026-12-23"));
        if (day) book({
          key: `review-${report.id}`, title: `Q4 performance review: ${report.name}`, type: "Review", day, time: clock(15 * 60 + r.int(0, 4) * 30),
          mins: 45, platform: "In-person", creator: hr[0], people: [manager, report, ...r.some(hr, 1)],
          agenda: "Meeting room 2.\n1. Self-assessment\n2. Manager rating and evidence\n3. Goals for next half\n4. Development plan",
        });
      }
    });
  });

  const openings = await ctx.db.candidate.findMany({ where: { job: { orgId: org.id }, stage: { in: ["SCREENING", "INTERVIEW", "OFFER", "HIRED"] } }, select: { id: true, name: true, job: { select: { title: true } } }, take: 30 });
  const interviewers = [...org.managers, ...org.hr];
  const interviews = openings.length ? openings : [{ id: "a", name: "Candidate", job: { title: "Software Engineer" } }, { id: "b", name: "Candidate", job: { title: "Sales Executive" } }];
  interviews.forEach((c, i) => {
    const pool = days.filter((d) => [2, 4].includes(weekday(d)));
    const day = pool[Math.min(pool.length - 1, Math.floor(((i + 1) * pool.length) / (interviews.length + 1)))];
    if (!day || !interviewers.length) return;
    book({
      key: `interview-${c.id}`, title: `Interview: ${c.job.title}${c.name === "Candidate" ? "" : ` (${c.name})`}`, type: "Interview", day,
      time: clock(12 * 60 + r.int(0, 3) * 30), mins: 45, platform: "Microsoft Teams", creator: hr[0], people: [r.pick(interviewers), ...r.some(hr, 1)],
      agenda: "Technical and role fit round. Scorecard in the recruitment page after the call.",
    });
  });

  // One live workshop per week at most, whichever day and database the fill runs on; it takes only people free all day.
  const recentWorkshops = await ctx.db.meeting.count({ where: { orgId: org.id, id: { startsWith: demoId("meet", org.slug, "workshop") }, scheduledAt: { gte: at(addDays(ctx.today, -7), "00:00") } } });
  const biggest = org.departments.map((d) => org.employees.filter((e) => e.departmentId === d.id)).sort((a, b) => b.length - a.length)[0] ?? [];
  const [dayStart, dayEnd] = [at(ctx.today, "09:30").getTime(), at(ctx.today, "18:00").getTime()];
  const free = biggest.filter((e) => !(busy.get(e.id) ?? []).some(([s, f]) => s < dayEnd && dayStart < f));
  if (!recentWorkshops && free.length >= 2 && days.includes(ctx.today)) {
    book({
      key: `workshop-${ctx.today}`, title: "Year-end planning workshop", type: "Team", day: ctx.today, time: "09:30", mins: 510, platform: "In-person",
      agenda: "Conference room A, full day.\n1. Review of this year's goals\n2. Lessons learned\n3. Priorities for next quarter\n4. Team charter and working agreements",
      creator: free.find((e) => e.role === "MANAGER") ?? hr[0], people: free,
    });
  }

  tally.add("meetings", await insertAll(meetings, (data) => ctx.db.meeting.createMany({ data, skipDuplicates: true })));
  tally.add("meeting participants", await insertAll(people, (data) => ctx.db.meetingParticipant.createMany({ data, skipDuplicates: true })));
}
