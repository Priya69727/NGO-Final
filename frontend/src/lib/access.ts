import type { AuthUser } from '../context/AuthContext';

export type AppRole = AuthUser['role'];

const OPS: AppRole[] = ['Admin', 'Project Manager', 'Staff'];
const PEOPLE_MANAGERS: AppRole[] = ['Admin', 'Project Manager', 'Staff', 'HR'];

/**
 * Route access matrix (longest matching prefix wins).
 * Mirrors the server-side rules in backend/app/api — the API remains the source of truth.
 */
const RULES: [prefix: string, roles: AppRole[]][] = [
  ['/dashboard', OPS],
  ['/home', ['Volunteer', 'Board']],
  ['/projects', OPS],
  ['/projects/activate', ['Admin']],
  ['/projects/proposals', ['Admin', 'Project Manager']],
  ['/projects/planning', ['Admin', 'Project Manager']],
  ['/events', OPS],
  ['/beneficiaries', OPS],
  ['/resources', OPS],
  ['/reports', OPS],
  ['/people-management', PEOPLE_MANAGERS],
  ['/people-management/workspace', [...PEOPLE_MANAGERS, 'Employee', 'Intern', 'Volunteer']],
  ['/people-management/calendar', PEOPLE_MANAGERS],
  ['/people-management/tasks', [...PEOPLE_MANAGERS, 'Employee', 'Intern', 'Volunteer']],
  ['/people-management/attendance', [...PEOPLE_MANAGERS, 'Employee', 'Intern']],
  ['/people-management/hr', PEOPLE_MANAGERS],
  ['/people-management/interns', PEOPLE_MANAGERS],
  ['/people-management/volunteers', PEOPLE_MANAGERS],
  ['/occasions', ['Admin', 'Staff']],
  ['/engagement', ['Admin', 'Staff']],
  ['/outcomes', ['Admin', 'Staff']],
  ['/communication', ['Admin', 'Project Manager', 'HR', 'Staff', 'Volunteer', 'Board']],
  ['/birthday-project', ['Admin', 'Staff']],
  ['/donor-management', ['Admin', 'Staff']],
  ['/admin', ['Admin']],
];

export function canAccess(role: AppRole | undefined, path: string): boolean {
  if (!role) return false;
  let best: [string, AppRole[]] | null = null;
  for (const rule of RULES) {
    const [prefix] = rule;
    if ((path === prefix || path.startsWith(prefix + '/')) && (!best || prefix.length > best[0].length)) best = rule;
  }
  return best ? best[1].includes(role) : false;
}

export function homeFor(role: AppRole | undefined): string {
  if (role === 'Member') return '/access-pending';
  if (role === 'Volunteer' || role === 'Board') return '/home';
  if (role === 'HR') return '/people-management/hr';
  if (role === 'Employee' || role === 'Intern') return '/people-management/workspace?view=attendance';
  return '/dashboard';
}
