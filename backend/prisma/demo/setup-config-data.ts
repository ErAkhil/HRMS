type Office = { name: string; address: string; lat: number; lng: number; radius: number; active?: boolean };

export const OFFICES: Record<string, Office[]> = {
  monja: [
    { name: "Headquarters", address: "A-41, Sector 62, Noida, Uttar Pradesh 201309", lat: 28.6271, lng: 77.3727, radius: 300 },
    { name: "Bengaluru Office", address: "80 Feet Road, Koramangala 4th Block, Bengaluru, Karnataka 560034", lat: 12.9352, lng: 77.6245, radius: 250 },
  ],
  infosys: [
    { name: "Electronic City Campus", address: "Hosur Road, Electronic City Phase 1, Bengaluru, Karnataka 560100", lat: 12.8452, lng: 77.6602, radius: 500 },
    { name: "Hinjawadi Campus", address: "Rajiv Gandhi Infotech Park, Phase 1, Hinjawadi, Pune, Maharashtra 411057", lat: 18.5912, lng: 73.7389, radius: 500 },
    { name: "Mysuru Development Centre", address: "Hebbal Electronic City, Mysuru, Karnataka 570027", lat: 12.3536, lng: 76.5996, radius: 450 },
  ],
  unikove: [
    { name: "Head Office", address: "H-77, Sector 63, Noida, Uttar Pradesh 201301", lat: 28.628, lng: 77.379, radius: 250 },
  ],
  netsmartz: [
    { name: "Mohali Office", address: "Plot D-199, Industrial Area Phase 8B, Mohali, Punjab 160055", lat: 30.711, lng: 76.692, radius: 300 },
    { name: "Chandigarh IT Park", address: "Rajiv Gandhi Chandigarh Technology Park, Chandigarh 160101", lat: 30.727, lng: 76.845, radius: 300 },
  ],
  ibm: [
    { name: "Manyata Tech Park", address: "Manyata Embassy Business Park, Nagavara, Bengaluru, Karnataka 560045", lat: 13.0475, lng: 77.62, radius: 500 },
    { name: "Embassy Golflinks", address: "Embassy Golflinks Business Park, Domlur, Bengaluru, Karnataka 560071", lat: 12.9516, lng: 77.6413, radius: 400 },
    { name: "Gurugram Cyber City", address: "DLF Cyber City, Phase 2, Gurugram, Haryana 122002", lat: 28.495, lng: 77.089, radius: 400 },
    { name: "Kolkata Office (closed)", address: "Salt Lake Sector V, Kolkata, West Bengal 700091", lat: 22.5726, lng: 88.4339, radius: 300, active: false },
  ],
  "saffron-leaf": [
    { name: "Studio", address: "C-14, Sardar Patel Marg, C-Scheme, Jaipur, Rajasthan 302001", lat: 26.9124, lng: 75.7873, radius: 200 },
  ],
  "vayu-logistics": [
    { name: "Head Office", address: "Plot 112, Udyog Vihar Phase IV, Gurugram, Haryana 122015", lat: 28.502, lng: 77.087, radius: 300 },
    { name: "Bhiwandi Warehouse", address: "Rahnal Village, Bhiwandi, Thane, Maharashtra 421302", lat: 19.2813, lng: 73.0483, radius: 600 },
    { name: "Chennai Hub", address: "GST Road, Guindy, Chennai, Tamil Nadu 600032", lat: 13.0067, lng: 80.2206, radius: 500 },
  ],
  "kalpa-health": [
    { name: "Pune Office", address: "4th Floor, Sai Capital, Baner Road, Pune, Maharashtra 411045", lat: 18.559, lng: 73.7868, radius: 250 },
  ],
};

/** Used for a company not listed above. */
export const FALLBACK_OFFICE: Office = { name: "Head Office", address: "Connaught Place, New Delhi 110001", lat: 28.6315, lng: 77.2167, radius: 300 };

export const SCHEDULES = [
  { key: "general", name: "General Shift (9:30 AM – 6:30 PM)", startTime: "09:30", endTime: "18:30", breakMinutes: 60, lateGraceMinutes: 15, earlyGraceMinutes: 15 },
  { key: "early", name: "Early Shift (7 AM – 4 PM)", startTime: "07:00", endTime: "16:00", breakMinutes: 45, lateGraceMinutes: 10, earlyGraceMinutes: 10 },
  { key: "late", name: "Late Shift (1 PM – 10 PM)", startTime: "13:00", endTime: "22:00", breakMinutes: 45, lateGraceMinutes: 10, earlyGraceMinutes: 10 },
  { key: "night", name: "Night Support (9 PM – 6 AM)", startTime: "21:00", endTime: "06:00", breakMinutes: 60, lateGraceMinutes: 10, earlyGraceMinutes: 10 },
] as const;

/** Which schedule a department's people work, when not the general one. */
export const DEPT_SCHEDULE: Record<string, (typeof SCHEDULES)[number]["key"]> = {
  "Customer Support": "late", Operations: "early", Logistics: "early",
};

export const WORKFLOWS = [
  { key: "welcome", name: "New joiner welcome kit", description: "Emails the welcome pack and creates IT and badge requests when someone is added.", trigger: "Employee created" },
  { key: "leave-nudge", name: "Leave approval reminder", description: "Reminds the approver when a leave request has waited two working days.", trigger: "Leave request pending for 2 days" },
  { key: "probation", name: "Probation review", description: "Asks the manager for a probation review 90 days after the start date.", trigger: "90 days after joining" },
  { key: "exit", name: "Exit clearance", description: "Opens asset return, knowledge transfer and final settlement tasks.", trigger: "Resignation recorded" },
  { key: "birthday", name: "Birthday wishes", description: "Posts a birthday message in #general.", trigger: "Employee birthday" },
  { key: "payroll", name: "Month-end payroll checklist", description: "Reminds HR to lock attendance and review claims before running payroll.", trigger: "3 days before month end" },
] as const;

export const SUBSCRIPTION_END = { BASIC: "2027-12-31", PRO: "2027-01-31", PRO_PLUS: "2027-03-31", PRO_MAX: "2027-09-30" } as const;

export const ORG_DETAILS: Record<string, { address: string; taxId: string }> = {
  monja: { address: "A-41, Sector 62, Noida, Uttar Pradesh 201309", taxId: "09AAKCM4417R1Z6" },
  infosys: { address: "Hosur Road, Electronic City Phase 1, Bengaluru, Karnataka 560100", taxId: "29AABCI1209F1ZP" },
  unikove: { address: "H-77, Sector 63, Noida, Uttar Pradesh 201301", taxId: "09AAFCU6623L1Z1" },
  netsmartz: { address: "Plot D-199, Industrial Area Phase 8B, Mohali, Punjab 160055", taxId: "03AAJFN3381D1Z9" },
  ibm: { address: "Manyata Embassy Business Park, Nagavara, Bengaluru, Karnataka 560045", taxId: "29AAACI4403L1ZC" },
};
