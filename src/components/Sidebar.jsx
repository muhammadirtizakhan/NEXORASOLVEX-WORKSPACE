import { useEffect } from 'react';
import { NavLink } from 'react-router-dom';
import { Activity, Bell, BriefcaseBusiness, CalendarCheck, ClipboardList, FileCheck2, FolderOpen, LayoutDashboard, Megaphone, Settings, ShieldCheck, Trash2, UserRound, Users } from 'lucide-react';
import { useResource, useWorkspace } from '../app/api';
import MyTasksSidebar from './MyTasksSidebar';
import ProjectsSidebar from './ProjectsSidebar';

export default function Sidebar({ isSidebarOpen, setIsSidebarOpen }) {
  const { admin, currentWorkspace } = useWorkspace();
  const { data, refresh } = useResource('/notifications/unread-count', { pollMs: 30_000 });
  useEffect(() => {
    window.addEventListener('workspace-notifications-read', refresh);
    return () => window.removeEventListener('workspace-notifications-read', refresh);
  }, [refresh]);
  const items = [
    [admin ? 'Overview' : 'My Dashboard', '/', LayoutDashboard],
    [admin ? 'Projects' : 'My Projects', '/projects', FolderOpen],
    [admin ? 'Tasks & Milestones' : 'My Tasks', '/tasks', ClipboardList],
    [admin ? 'Work Submissions' : 'My Submissions', '/submissions', FileCheck2],
    ...(admin ? [['People Operations', '/team', Users], ['Reports & Analytics', '/reports', Activity]] : []),
    ['Announcements', '/announcements', Megaphone],
    ['Notifications', '/notifications', Bell],
    ...(admin ? [['Settings', '/settings', Settings], ['Trash', '/trash', Trash2], ['Admin Management', '/admins', ShieldCheck]] : []),
    ['Attendance', '/attendance', CalendarCheck],
    ['My Profile', '/profile', UserRound],
  ];

  return <>
    {isSidebarOpen && <button aria-label="Close navigation" className="fixed inset-0 z-20 bg-black/40 lg:hidden" onClick={() => setIsSidebarOpen(false)} />}
    <aside className={'workspace-sidebar z-30 flex w-64 shrink-0 flex-col h-dvh border-r border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 max-lg:fixed max-lg:inset-y-0 max-lg:left-0 max-lg:transition-transform ' + (isSidebarOpen ? 'translate-x-0' : 'max-lg:-translate-x-full')}>
      <div className="p-5 flex items-center gap-3 border-b border-zinc-200 dark:border-zinc-800">
        <BriefcaseBusiness size={20} className="shrink-0 text-blue-600" /><div className="min-w-0"><p className="font-semibold truncate">{currentWorkspace?.name}</p>
          <p className="text-xs text-zinc-500">{admin ? 'Admin' : 'Employee'}</p></div>
      </div>
      <div className="overflow-y-auto flex-1 pb-5">
        <nav aria-label="Workspace navigation" className="p-3">
          {items.map(([label, href, Icon]) => <NavLink key={href} end={href === '/'} to={href} onClick={() => setIsSidebarOpen(false)}
            className={({ isActive }) => 'flex items-center gap-3 rounded px-3 py-2 text-sm ' + (isActive ? 'bg-blue-50 text-blue-800 dark:bg-zinc-800 dark:text-white' : 'hover:bg-zinc-100 dark:hover:bg-zinc-800')}>
            <Icon size={16} />{label}
            {href === '/notifications' && data?.unread > 0 && <span className="feature-pill ml-auto" aria-label={data.unread + ' unread'}>{data.unread > 99 ? '99+' : data.unread}</span>}
          </NavLink>)}
        </nav>
        <MyTasksSidebar /><ProjectsSidebar />
      </div>
    </aside>
  </>;
}
