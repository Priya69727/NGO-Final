import { Link } from 'react-router-dom';
import { Briefcase, CalendarDays, GraduationCap, UserCheck, ArrowRight, Sparkles, ShieldCheck, type LucideIcon } from 'lucide-react';
import { ACCENT } from '../../components/people';

const MODULES: { to: string; title: string; desc: string; color: string; Icon: LucideIcon; tabs: string[] }[] = [
  { to: '/people-management/hr', title: 'HR & Staff', desc: 'Manage employees, departments, recruitment, leave, performance, and payroll.', color: ACCENT.hr, Icon: Briefcase, tabs: ['Dashboard', 'Employees', 'Departments', 'Recruitment', 'Leave', 'Payroll'] },
  { to: '/people-management/interns', title: 'Intern Management', desc: 'Manage applications, internship work, mentor feedback, and completion records.', color: ACCENT.intern, Icon: GraduationCap, tabs: ['Applications', 'Intern List', 'Internship Work', 'Mentor Feedback', 'Certificates'] },
  { to: '/people-management/volunteers', title: 'Volunteer Management', desc: 'Manage applications, assignments, skills, performance, and recognition.', color: ACCENT.volunteer, Icon: UserCheck, tabs: ['Applications', 'Volunteer List', 'Assignments', 'Skills', 'Performance', 'Recognition'] },
];

export default function PeopleIndex() {
  return (
    <div className="flex flex-col gap-6">
      <section className="people-overview-hero relative overflow-hidden rounded-[24px] px-6 py-7 text-white shadow-[0_18px_40px_rgba(36,50,71,0.18)] md:px-8 md:py-9">
        <div className="relative z-10 max-w-2xl">
          <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.2em] text-teal-200"><Sparkles size={15} /> People operations hub</div>
          <h1 className="mt-3 text-3xl font-black tracking-tight md:text-4xl">People Management</h1>
          <p className="mt-3 max-w-xl text-sm leading-6 text-slate-200 md:text-base">Build a thoughtful employee, intern, and volunteer experience from one calm, connected workspace.</p>
          <div className="mt-6 flex flex-wrap gap-2.5">
            {['3 people teams', 'Shared workforce tools', 'Live operational data'].map(item => <span key={item} className="rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-semibold text-slate-100 backdrop-blur-sm">{item}</span>)}
          </div>
        </div>
        <div className="people-overview-orbit absolute -right-16 -top-20 hidden h-72 w-72 rounded-full border border-teal-200/20 md:block" />
        <div className="people-overview-orbit people-overview-orbit--small absolute -bottom-24 right-24 hidden h-52 w-52 rounded-full border border-white/10 md:block" />
        <div className="absolute bottom-6 right-8 hidden max-w-[220px] rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-md lg:block">
          <ShieldCheck size={18} className="text-teal-200" />
          <p className="mt-2 text-sm font-bold">One connected view</p>
          <p className="mt-1 text-xs leading-5 text-slate-300">From first application to everyday contribution.</p>
        </div>
      </section>

      <div className="flex items-end justify-between gap-3">
        <div><h2 className="text-xl font-black tracking-tight text-slate-900">Choose a people team</h2><p className="mt-1 text-sm text-slate-500">Jump into the workspace that needs your attention.</p></div>
        <span className="hidden text-xs font-bold uppercase tracking-[0.14em] text-teal-700 sm:block">Mission, people, impact</span>
      </div>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
        {MODULES.map(({ to, title, desc, color, Icon, tabs }) => (
          <Link key={to} to={to} className="people-overview-module-card card group flex min-h-[250px] flex-col gap-4 overflow-hidden p-5 transition duration-200 hover:-translate-y-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500" style={{ borderTop: `4px solid ${color}` }}>
            <div className="flex items-start justify-between gap-3">
              <div className="rounded-2xl p-3.5 shadow-sm" style={{ background: `${color}1A`, color }}><Icon size={24} /></div>
              <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-slate-500">{tabs.length} work areas</span>
            </div>
            <div>
              <h2 className="text-xl font-black tracking-tight text-slate-800" style={{ fontFamily: 'Nunito, sans-serif' }}>{title}</h2>
              <p className="mt-2 text-sm leading-6 text-slate-500">{desc}</p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {tabs.slice(0, 2).map(t => <span key={t} className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[10px] font-semibold text-slate-500">{t}</span>)}
              {tabs.length > 2 && <span className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[10px] font-semibold text-slate-500">+{tabs.length - 2} more</span>}
            </div>
            <span className="mt-auto flex items-center justify-between border-t border-slate-100 pt-3 text-sm font-bold text-teal-800">
              Open workspace <ArrowRight className="transition-transform group-hover:translate-x-1" size={17} />
            </span>
          </Link>))}
      </div>
      <section className="card overflow-hidden border border-teal-100">
        <Link to="/people-management/workspace" className="group flex flex-wrap items-center gap-4 p-5 transition hover:bg-teal-50/60 sm:p-6">
          <span className="rounded-2xl bg-teal-50 p-3 text-teal-800"><CalendarDays size={22} /></span>
          <span className="min-w-0 flex-1">
            <span className="block text-[10px] font-bold uppercase tracking-[0.16em] text-teal-700">One shared workforce workspace</span>
            <span className="mt-1 block text-lg font-black text-slate-900">Schedule, tasks & attendance</span>
            <span className="mt-1 block text-sm text-slate-500">Review team schedules, assigned work, and all attendance records from one place.</span>
          </span>
          <ArrowRight size={19} className="text-teal-700 transition-transform group-hover:translate-x-1" />
        </Link>
      </section>
    </div>
  );
}
