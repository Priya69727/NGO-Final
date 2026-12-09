import type { AppRole } from './access';

/** Built-in demo logins. Must match backend/scripts/seed_users.py. */
export const DEMO_ACCOUNTS: { role: AppRole; label?: string; email: string; password: string; blurb: string }[] = [
  { role: 'Admin', email: 'admin@hopefoundation.org', password: 'Admin@Hope2026', blurb: 'Full access, approvals & user roles' },
  { role: 'Project Manager', email: 'manager@hopefoundation.org', password: 'Manager@Hope2026', blurb: 'Proposals, planning & projects' },
  { role: 'HR', email: 'hr@hopefoundation.org', password: 'HR@Hope2026', blurb: 'People records, leave & payroll' },
  { role: 'Staff', email: 'staff@hopefoundation.org', password: 'Staff@Hope2026', blurb: 'Operations, donors & communication' },
  { role: 'Employee', email: 'employee@hopefoundation.org', password: 'Employee@Hope2026', blurb: 'My attendance, tasks & profile' },
  { role: 'Employee', label: 'Priya Sharma', email: 'priyamali@gmail.com', password: 'K3M9g-zURyOJlC04L5HZSZc-', blurb: 'Employee attendance & profile' },
  { role: 'Employee', label: 'Navita', email: 'navita@gmail.com', password: 'DxBn68I_V33nJxb5yiiid9HM', blurb: 'Employee attendance & profile' },
  { role: 'Intern', email: 'intern@hopefoundation.org', password: 'Intern@Hope2026', blurb: 'My internship, attendance & tasks' },
  { role: 'Volunteer', email: 'volunteer@hopefoundation.org', password: 'Volunteer@Hope2026', blurb: 'My tasks & upcoming events' },
  { role: 'Board', email: 'board@hopefoundation.org', password: 'Board@Hope2026', blurb: 'Read-only organisation overview' },
  { role: 'Member', email: 'member@hopefoundation.org', password: 'Member@Hope2026', blurb: 'Registration access pending' },
];
