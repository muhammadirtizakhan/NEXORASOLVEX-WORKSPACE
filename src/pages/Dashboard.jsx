import { useState } from 'react';
import { Plus } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useResource, useWorkspace } from '../app/api';
import { button, card, dateInput, Heading, link, LoadError, muted, overdue, ProgressBar, today } from '../app/ui';
import StatsGrid from '../components/StatsGrid';
import ProjectOverview from '../components/ProjectOverview';
import TasksSummary from '../components/TasksSummary';
import CreateProjectDialog from '../components/CreateProjectDialog';
import { SubmissionFeed } from '../components/SubmissionFeed';
import { Announcements } from './Announcements';
import ActivityList from '../components/ActivityList';

function AdminDashboard({ user, projects }) {
  const review = useResource('/review-count');
  const invites = useResource('/invitations');
  const [creating, setCreating] = useState(false);
  const openProjects = projects.filter(project => !project.archivedAt);
  const tasks = openProjects.flatMap(project => project.tasks);
  const blocked = tasks.filter(task => task.blocker && task.status !== 'DONE');
  const milestones = openProjects.flatMap(project => project.milestones.filter(item => !item.completed)
    .map(item => ({ ...item, project }))).sort((a, b) => a.due_date.localeCompare(b.due_date)).slice(0, 5);
  const overdueProjects = openProjects.filter(project => project.end_date && dateInput(project.end_date) < today() &&
    !['COMPLETED', 'CANCELLED'].includes(project.status));
  const pendingInvites = invites.data?.filter(item => !item.acceptedAt && !item.revokedAt && new Date(item.expiresAt) > new Date());
  return <>
    <div className="flex flex-wrap items-start justify-between gap-3">
      <Heading detail="Organization overview">Welcome back, {user.name}</Heading>
      <button className={button} onClick={() => setCreating(true)}><Plus size={16} /> New Project</button>
      {creating && <CreateProjectDialog isDialogOpen setIsDialogOpen={setCreating} />}
    </div>
    <StatsGrid />
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="lg:col-span-2 min-w-0 space-y-6">
        <ProjectOverview />
        <section className="space-y-3"><h2 className="font-semibold">Recent work submissions</h2><SubmissionFeed compact /></section>
      </div>
      <div className="space-y-6 min-w-0">
        <section className={card + ' space-y-3 text-sm'}>
          <h2 className="font-semibold">Operations</h2>
          <p>{openProjects.filter(project => project.status === 'ACTIVE').length} active · {openProjects.filter(project => project.status === 'ON_HOLD').length} on hold · {overdueProjects.length} overdue projects</p>
          <p>{tasks.length} tasks · {tasks.filter(overdue).length} overdue</p>
          <p><Link className={link} to="/submissions?status=PENDING">Pending reviews</Link> · {review.data ?? '…'}</p>
          <p><Link className={link} to="/team">Open invitations</Link> · {pendingInvites?.length ?? '…'}</p>
          <p><Link className={link} to="/notifications">Operational alerts</Link></p>
          {review.error && <LoadError error={review.error} retry={review.refresh} />}
          {invites.error && <LoadError error={invites.error} retry={invites.refresh} />}
          <h3 className="font-medium">Blockers · {blocked.length}</h3>
          {blocked.slice(0, 5).map(task => <p className="break-words" key={task.id}><Link className={link} to={'/taskDetails?id=' + task.id}>{task.title}</Link> · {task.blocker}</p>)}
          <h3 className="font-medium">Upcoming and overdue milestones</h3>
          {milestones.map(item => <p key={item.id}><Link className={link} to={'/projectsDetail?id=' + item.project.id + '&tab=milestones'}>{item.title}</Link> · {dateInput(item.due_date)}</p>)}
          {!milestones.length && <p className={muted}>No open milestones.</p>}
        </section>
        <TasksSummary />
      </div>
      <section className="min-w-0 space-y-3 lg:col-span-3"><h2 className="font-semibold">Recent activity</h2><ActivityList label="Recent activity" limit={5} /></section>
    </div>
  </>;
}

function EmployeeDashboard({ user, projects }) {
  const tasks = projects.flatMap(project => project.tasks);
  const deadlines = tasks.filter(task => task.status !== 'DONE' && task.due_date).sort((a, b) => a.due_date.localeCompare(b.due_date));
  return <>
    <Heading detail="Your assigned projects, deadlines, and feedback">Welcome back, {user.name}</Heading>
    <div className="grid sm:grid-cols-3 gap-4 mb-6">
      {[['My projects', projects.length, '/projects'], ['Open tasks', tasks.filter(task => task.status !== 'DONE').length, '/tasks'],
        ['Overdue tasks', tasks.filter(overdue).length, '/tasks']].map(([label, value, href]) =>
        <Link className={card + ' hover:border-blue-500'} key={label} to={href}><span className={muted}>{label}</span><strong className="block text-2xl">{value}</strong></Link>)}
    </div>
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="space-y-3">
        <h2 className="font-semibold">My deadlines</h2>
        {!deadlines.length && <p className={muted}>No open deadlines.</p>}
        {deadlines.slice(0, 6).map(task => <article className={card + ' space-y-2'} key={task.id}>
          <Link className={link} to={'/taskDetails?id=' + task.id}>{task.title}</Link>
          <p className={muted}>{dateInput(task.due_date)}{overdue(task) ? ' · Overdue' : ''}</p>
          <ProgressBar value={task.progress} label="Task progress" />
        </article>)}
        <h2 className="font-semibold">My projects</h2>
        {projects.slice(0, 5).map(project => <article key={project.id} className={card + ' space-y-2'}>
          <Link className={link} to={'/projectsDetail?id=' + project.id}>{project.name}</Link>
          <ProgressBar value={project.progress} label="Assigned work progress" />
        </article>)}
        {!projects.length && <p className={muted}>Your assigned projects will appear here.</p>}
      </div>
      <div className="space-y-4">
        <h2 className="font-semibold">Recent submissions and feedback</h2><SubmissionFeed compact />
        <h2 className="font-semibold">Announcements</h2><Announcements compact />
      </div>
    </div>
  </>;
}

export default function Dashboard() {
  const { user, admin, currentWorkspace } = useWorkspace();
  return <div className="min-w-0">
    {admin ? <AdminDashboard user={user} projects={currentWorkspace.projects} /> : <EmployeeDashboard user={user} projects={currentWorkspace.projects} />}
  </div>;
}
