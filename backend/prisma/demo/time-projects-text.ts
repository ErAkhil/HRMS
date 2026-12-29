export type ProjectTemplate = { key: string; name: string; description: string; billable: boolean; tasks: readonly string[] };

export const PROJECTS: readonly ProjectTemplate[] = [
  {
    key: "portal", name: "Customer Portal Revamp", billable: true,
    description: "Rebuild the self-service portal on the new design system with faster search and a guided support flow.",
    tasks: [
      "Finalise portal information architecture", "Build the new login and SSO flow", "Migrate account settings pages", "Implement order history with filters",
      "Accessibility audit of the checkout pages", "Load test the search API", "Write release notes for the beta", "Fix layout issues on small screens",
      "Hook up analytics events", "UAT sign-off with the customer team", "Set up feature flags for gradual rollout", "Translate portal strings into Hindi",
    ],
  },
  {
    key: "mobile", name: "Field Sales Mobile App", billable: true,
    description: "Android and iOS app for the field sales team: visit logging, offline catalogue and order capture.",
    tasks: [
      "Offline sync for the product catalogue", "Visit check-in with GPS", "Order capture screen", "Push notifications for approvals",
      "Crash reporting and monitoring", "Play Store listing and screenshots", "Battery usage optimisation", "Beta test with the Punjab sales team",
      "Dark mode support", "Fix sync conflicts on poor networks",
    ],
  },
  {
    key: "data", name: "Data Platform Migration", billable: true,
    description: "Move reporting from the legacy warehouse to the cloud lakehouse, with daily pipelines and governed access.",
    tasks: [
      "Inventory legacy reports", "Design the bronze/silver/gold layers", "Build the sales ingestion pipeline", "Backfill two years of invoices",
      "Set up row-level access policies", "Reconcile revenue numbers with finance", "Decommission the old ETL jobs", "Document the data dictionary",
      "Alerting for failed pipeline runs", "Cost review of the cluster sizes",
    ],
  },
  {
    key: "security", name: "ISO 27001 Readiness", billable: false,
    description: "Close the gaps found in the internal audit before the certification audit in February.",
    tasks: [
      "Update the access control policy", "Quarterly user access review", "Laptop disk encryption rollout", "Vendor risk assessments",
      "Incident response tabletop exercise", "Security awareness training for all staff", "Collect evidence for Annex A controls", "Fix findings from the pen test",
    ],
  },
  {
    key: "website", name: "Corporate Website Redesign", billable: true,
    description: "New marketing site with case studies, careers pages and a headless CMS the marketing team can edit.",
    tasks: [
      "Wireframes for the home page", "Set up the headless CMS", "Careers page with open roles feed", "Write three customer case studies",
      "SEO redirects from the old site", "Performance budget and image optimisation", "Cookie consent banner", "Launch checklist and go-live",
    ],
  },
  {
    key: "analytics", name: "Operations Analytics Dashboard", billable: true,
    description: "Live dashboard for delivery, utilisation and SLA metrics for the leadership team.",
    tasks: [
      "Agree KPI definitions with leadership", "Build the utilisation model", "SLA breach drill-down view", "Weekly email digest",
      "Role-based access to dashboards", "Mobile layout for the dashboard", "Data quality checks on the source tables", "Training session for managers",
    ],
  },
  {
    key: "erp", name: "ERP Upgrade", billable: true,
    description: "Upgrade finance and procurement modules to the latest ERP release with minimal downtime.",
    tasks: [
      "Fit-gap analysis for procurement", "Test custom reports on the new version", "Data migration rehearsal", "Cutover plan and rollback steps",
      "Train the finance super users", "Retire unused customisations",
    ],
  },
  {
    key: "internal", name: "Internal Operations", billable: false,
    description: "Hiring, onboarding, internal tooling and other non-billable work.",
    tasks: [
      "Interview panel for open roles", "Onboarding buddy for new joiners", "Update the internal wiki", "Plan the year-end team offsite",
      "Laptop refresh for the design team", "Review the travel policy draft",
    ],
  },
];

/** Tasks that don't belong to a project, so everybody has something on their own list. */
export const PERSONAL_TASKS = [
  "Complete the annual compliance training", "Update your profile and emergency contacts", "Submit your Q4 self-assessment",
  "Read and acknowledge the updated leave policy", "Prepare handover notes before the holidays", "Plan Q1 goals with your manager",
  "Book your annual health check-up", "Share feedback on the new expense tool", "Clean up shared drive folders you own", "Finish the POSH awareness course",
];
