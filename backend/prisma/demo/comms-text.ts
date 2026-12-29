/** A short exchange: each line is [speaker index, text]. {0}, {1}, {2} become the speakers' first names. */
export type Script = readonly (readonly [number, string])[];

export const GENERAL: Script[] = [
  [[0, "Good morning everyone! Reminder that the office pantry is being restocked today, so snacks will be back after lunch."], [1, "Finally 🙌"], [2, "Thanks {0}!"]],
  [[0, "Please welcome the new joiners this week. Say hi when you see them around!"], [1, "Welcome aboard! 🎉"], [2, "Welcome! Ping me if you need help finding your way around the tools."]],
  [[0, "Wi-Fi on the 3rd floor is flaky again. IT has been informed and expects a fix by 3 pm."], [1, "Same here, I've switched to the guest network for now."], [0, "Update: it's fixed. Thanks for your patience."]],
  [[0, "Town hall is on Friday at 4 pm. Please send your questions for the leadership team by Thursday."], [1, "Will it be recorded? I'm at a client site that day."], [0, "Yes, the recording will be shared here."]],
  [[0, "Payslips for the month are out. Check the Payroll page and raise a helpdesk ticket if anything looks off."], [1, "Got mine, thanks!"]],
  [[0, "Diwali celebration photos are up on the shared drive. What a day!"], [1, "The rangoli competition was amazing 😄"], [2, "Team Sales won again, suspicious 👀"], [1, "Haha, no comment"]],
  [[0, "Reminder: please submit your investment declarations before the 15th so TDS is calculated correctly."], [1, "Is the form on the Documents page?"], [0, "Yes, under Tax. Upload your proofs there too."]],
  [[0, "Fire drill tomorrow at 11:30 am. Please follow the floor wardens to the assembly point."], [1, "Noted 👍"]],
  [[0, "Who's in for the Saturday cricket match? We need two more players."], [1, "Count me in!"], [2, "I'll bring the kit."], [0, "Great, see you at 7 am sharp."]],
  [[0, "The parking lot will be closed for maintenance on Monday. Please use the basement level."], [1, "Thanks for the heads-up."]],
  [[0, "Christmas and New Year holidays are on the calendar now. Plan your leave early so teams can cover."], [1, "Already applied, thanks {0}!"], [2, "Happy holidays in advance everyone 🎄"]],
  [[0, "Congratulations to everyone who completed the security awareness course this month!"], [1, "That phishing quiz was harder than I expected 😅"]],
];

export const RANDOM: Script[] = [
  [[0, "Anyone up for chai at 4?"], [1, "Always ☕"], [2, "Count me in"]],
  [[0, "Book recommendation: 'The Pragmatic Programmer'. Re-reading it and it still holds up."], [1, "Adding it to my list!"]],
  [[0, "The new biryani place near the metro is excellent. Highly recommend."], [1, "Lunch there on Friday?"], [0, "Done 😋"]],
  [[0, "Did anyone catch the match last night?"], [1, "What a finish! Couldn't sleep after that."], [2, "I fell asleep at the 40th over and regret everything."]],
  [[0, "Lost and found: a black water bottle in conference room B."], [1, "That's mine! Thank you 🙏"]],
  [[0, "Share your desk setup! Here's mine with the new monitor stand."], [1, "So clean 😍"], [2, "Mine is chaos, not sharing"]],
  [[0, "Weekend plans? I'm finally going trekking in the hills."], [1, "Nice! Send pictures."], [0, "Will do 🏔️"]],
  [[0, "Who keeps changing the AC to 18 degrees? 🥶"], [1, "Not me, I'm wearing a jacket indoors."], [2, "Guilty… sorry!"]],
];

export const DEPT: Record<string, Script[]> = {
  engineering: [
    [[0, "Heads-up: the release branch is cut. Please merge only critical fixes from now on."], [1, "I have one pending PR for the login timeout bug. Can I still get it in?"], [0, "Yes, tag me for review."], [1, "Done, thanks!"]],
    [[0, "Staging is down, looks like the database migration failed."], [1, "Checking… a column default conflicts with old rows."], [1, "Fixed and redeployed. Staging is back."], [0, "Thanks {1}, quick turnaround!"]],
    [[0, "Can someone review my PR for the reports export? It's small."], [2, "On it after standup."], [2, "Left two comments, otherwise looks good."], [0, "Addressed both, merging."]],
    [[0, "Production error rate spiked at 2:10 pm. Investigating."], [1, "Looks like the payment gateway timed out. Their status page shows an incident."], [0, "Recovered at 2:35. I'll write the incident note."]],
    [[0, "Sprint demo is tomorrow at 3. Please add your items to the deck."], [1, "Added the dashboard filters."], [2, "Added the notification settings page."]],
    [[0, "Should we upgrade the Node version this sprint or wait?"], [1, "Let's do it next sprint, after the release."], [2, "Agree. I'll create a ticket so we don't forget."]],
    [[0, "Unit test coverage on the payroll module is now at 87%. 🎯"], [1, "Nice work!"], [2, "Next target: the leave module."]],
  ],
  sales: [
    [[0, "Great news: the Sharma Logistics deal is signed! 🎉"], [1, "Congrats {0}! That was a long cycle."], [2, "Drinks on you then 😄"]],
    [[0, "Pipeline review at 11. Please update your opportunities in the CRM before then."], [1, "Updated mine."], [2, "Doing it now."]],
    [[0, "A prospect wants a demo of the payroll module on Thursday. Who's free?"], [1, "I can take it at 3 pm."], [0, "Perfect, sending you the details."]],
    [[0, "We're at 82% of the quarter target with three weeks left."], [1, "Two of my deals should close next week."], [0, "Let's push. Ping me if you need pricing approvals."]],
    [[0, "Customer asked for a 15% discount on a two-year contract. Thoughts?"], [1, "10% plus free onboarding usually works."], [0, "Good idea, I'll propose that."]],
    [[0, "Updated pitch deck is in the shared folder. Please use this version from now on."], [1, "Thanks! The new case study slide is great."]],
  ],
  hr: [
    [[0, "Three offer letters to send this week. I've drafted them on the Documents page."], [1, "I'll review them by end of day."]],
    [[0, "Reminder: probation reviews due for two people this month."], [1, "I've set up meetings with their managers."]],
    [[0, "Attendance corrections are piling up. Can managers clear theirs before payroll cutoff?"], [1, "I'll send a reminder in #general."]],
    [[0, "The leave policy update needs everyone's acknowledgement. Currently at 70%."], [1, "I'll nudge the remaining people individually."]],
    [[0, "Exit interview with the departing team member is scheduled for Friday."], [1, "Please make sure the laptop and access card are collected."], [0, "Added to the exit checklist."]],
  ],
  finance: [
    [[0, "Payroll inputs are locked for this month. Any late changes go to next month."], [1, "Noted. One claim came in late, I'll carry it forward."]],
    [[0, "Vendor payments are done for the week."], [1, "Thanks! Please share the summary with the controller."]],
    [[0, "Reimbursement claims above ₹10,000 need a second approval from now on."], [1, "Got it, I'll update the checklist."]],
    [[0, "TDS returns for the quarter are filed. 🙌"], [1, "Great job, that was quick this time."]],
  ],
  marketing: [
    [[0, "The year-end campaign goes live on Monday. Final creatives are in the drive."], [1, "Looks great! One typo on slide 3."], [0, "Fixed, thanks!"]],
    [[0, "Webinar registrations crossed 400 🎉"], [1, "Amazing! Let's send a reminder two days before."]],
    [[0, "Blog post on hybrid work policies is ready for review."], [1, "Reviewing now."], [1, "Approved with minor edits."]],
  ],
  support: [
    [[0, "Ticket backlog is down to 12, our lowest this quarter."], [1, "Great work everyone!"]],
    [[0, "A customer reported payslips not downloading. Can engineering check?"], [1, "Reproduced it. A fix is going out this afternoon."], [0, "Thanks, I'll update the customer."]],
    [[0, "New macro added for password reset questions. Please use it."], [1, "Very handy, thanks!"]],
  ],
  management: [
    [[0, "Quarterly business review deck is due Friday. Please send your sections."], [1, "Sending mine by Thursday."], [2, "Mine is ready, sharing now."]],
    [[0, "Hiring plan for next quarter: four engineers, two sales, one HR."], [1, "Can we prioritise the engineering roles?"], [0, "Agreed, let's open those first."]],
    [[0, "Office expansion: the landlord confirmed the 4th floor is available from February."], [1, "Great, that solves the seating problem."]],
  ],
  generic: [
    [[0, "Weekly update: all deliverables are on track. Two items slipped to next week."], [1, "Thanks {0}. Anything blocking?"], [0, "Waiting on input from another team, I've followed up."]],
    [[0, "Can someone cover my tasks on Friday? I'm on leave."], [1, "I can take them, share the list."], [0, "Thanks {1}, sent!"]],
    [[0, "Team lunch on Friday to celebrate the quarter? 🍕"], [1, "Yes please!"], [2, "I'm in."]],
    [[0, "Reminder to log your timesheets before Monday."], [1, "Done ✅"]],
    [[0, "Process doc is updated with the new approval steps."], [1, "Thanks, much clearer now."]],
  ],
};

export function deptScripts(name: string | null): Script[] {
  const n = (name ?? "").toLowerCase();
  if (/engineer|tech|develop|product|it\b|qa/.test(n)) return DEPT.engineering;
  if (/sales|business/.test(n)) return DEPT.sales;
  if (/human|hr|people|talent/.test(n)) return DEPT.hr;
  if (/financ|account/.test(n)) return DEPT.finance;
  if (/market|design|brand/.test(n)) return DEPT.marketing;
  if (/support|success|service|operation/.test(n)) return DEPT.support;
  if (/manage|leader|exec/.test(n)) return DEPT.management;
  return DEPT.generic;
}

export const LEADERSHIP: Script[] = [
  [[0, "Attrition this quarter is 4%, lower than last year. Exit feedback mostly mentions growth paths."], [1, "Let's discuss a career ladder in the next offsite."]],
  [[0, "Budget for next year: we need to finalise headcount by the 20th."], [1, "I'll send my team's numbers tomorrow."], [2, "Same here."]],
  [[0, "Increment cycle starts in January. Please keep ratings confidential until letters go out."], [1, "Understood."]],
  [[0, "A key client is unhappy with response times. Let's review support staffing."], [1, "I can lend one person from my team for a month."], [0, "Thanks, that helps."]],
];

export const HR_OPS: Script[] = [
  [[0, "Payroll cutoff is the 25th. Lock attendance by the 24th please."], [1, "Will do. Two corrections are still pending with managers."]],
  [[0, "Background verification came back clean for both new hires."], [1, "Great, I'll release the appointment letters."]],
  [[0, "Salary revisions approved by leadership. Updating the records today."], [1, "Remember to set the effective date to the 1st."]],
  [[0, "PF challan paid for the month."], [1, "Thanks! Filed the receipt in Documents."]],
];

export const DM: Script[] = [
  [[0, "Hey {1}, do you have five minutes to go over the report?"], [1, "Sure, give me ten minutes to wrap something up."], [0, "Perfect, thanks!"]],
  [[0, "Thanks for helping with the client call yesterday 🙏"], [1, "Anytime! It went well."]],
  [[0, "Could you share the latest version of the document?"], [1, "Sent it to your email."], [0, "Got it, thanks."]],
  [[0, "Are you joining the 3 pm meeting?"], [1, "Yes, running five minutes late."]],
  [[0, "I've applied for leave next Thursday, hope that's okay."], [1, "Yes, approved. Please hand over the open items to the team."], [0, "Will do."]],
  [[0, "Quick question: which template do we use for the monthly review?"], [1, "The one in the shared drive, updated last week."], [0, "Found it 👍"]],
  [[0, "Lunch today?"], [1, "Sure, 1:15?"], [0, "See you then."]],
  [[0, "Can we move our one-on-one to Wednesday?"], [1, "Wednesday at 11 works."], [0, "Updated the invite."]],
  [[0, "The task you assigned is done. I've attached the notes."], [1, "Great work, thanks {0}!"]],
  [[0, "Congrats on the promotion! 🎉"], [1, "Thank you so much!"]],
  [[0, "Did you get a chance to look at my claim?"], [1, "Approved it this morning."], [0, "Thanks!"]],
  [[0, "I'm stuck on the access request for the reports page, any idea who to ask?"], [1, "Raise a helpdesk ticket under IT, they're quick."]],
];
