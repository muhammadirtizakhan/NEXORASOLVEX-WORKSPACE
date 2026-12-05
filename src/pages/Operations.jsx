import { DeleteAction } from '../components/DeleteAction';
import { useState } from 'react';
import { ArrowUpRight, Bell, BellRing, CalendarClock, Check, ClipboardList, Megaphone, MessageSquare, Plus, TrendingUp, Users } from 'lucide-react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useAction, useApi, useResource, useWorkspace } from '../app/api';
import { button, card, dateInput, Field, Heading, input, link, LoadError, muted, secondary } from '../app/ui';
import ProjectTasks from '../components/ProjectTasks';
import { SubmissionCard, SubmissionFeed } from '../components/SubmissionFeed';

function MilestoneForm({ project, item, close }) {
  const { reload } = useWorkspace();
  const { busy, run } = useAction();
  const api = useApi();
  return <form className={card + ' space-y-3'} onSubmit={event => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void run(async () => {
      await api(item ? '/milestones/' + item.id : '/projects/' + project.id + '/milestones', {
        method: item ? 'PATCH' : 'POST',
        body: { title: form.get('title'), due_date: form.get('due_date'), completed: form.has('completed') },
      });
      await reload();
      close();
    }, 'Milestone saved');
  }}>
    <h3 className="font-semibold">{item ? 'Edit milestone' : 'Add milestone'}</h3>
    <Field label="Title"><input className={input} name="title" defaultValue={item?.title} maxLength={160} required /></Field>
    <Field label="Deadline"><input className={input} type="date" name="due_date" defaultValue={dateInput(item?.due_date)} required /></Field>
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="completed" defaultChecked={item?.completed} /> Completed</label>
    <div className="flex gap-2"><button className={button} disabled={busy}>Save milestone</button><button type="button" className={secondary} onClick={close}>Cancel</button></div>
  </form>;
}

export function Milestones({ project }) {
  const { admin, reload } = useWorkspace();
  const api = useApi();
  const { busy, run } = useAction();
  const [editing, setEditing] = useState(null);
  const canEdit = admin && !project.archivedAt;
  const completed = project.milestones.filter(item => item.completed).length;
  function toggle(item) {
    void run(async () => {
      await api('/milestones/' + item.id, { method: 'PATCH', body: { completed: !item.completed } });
      await reload();
    }, item.completed ? 'Milestone reopened' : 'Milestone completed');
  }
  return <section className="space-y-4">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <Heading detail={project.milestones.length ? completed + ' of ' + project.milestones.length + ' complete' : undefined}>Milestones</Heading>
      {canEdit && editing !== 'new' && <button className={button} onClick={() => setEditing('new')}><Plus size={16} /> Add milestone</button>}
    </div>
    {editing === 'new' && canEdit && <MilestoneForm project={project} close={() => setEditing(null)} />}
    {!project.milestones.length && <div className={card}>
      <h3 className="font-medium">No milestones scheduled</h3>
      {canEdit && <p className={muted}>Add a milestone to set a project deadline for a deliverable or phase.</p>}
    </div>}
    {project.milestones.map(item => editing === item.id && canEdit
      ? <MilestoneForm key={item.id} project={project} item={item} close={() => setEditing(null)} />
      : <article className={card + ' flex flex-wrap items-center justify-between gap-3'} key={item.id}>
        <div className="flex items-start gap-3 min-w-0">
          <span className="feature-icon">{item.completed ? <Check size={18} /> : <CalendarClock size={18} />}</span>
          <div className="min-w-0"><h3 className="font-semibold break-words">{item.title}</h3><p className={muted}>
            Due <time dateTime={dateInput(item.due_date)}>{new Date(dateInput(item.due_date) + 'T00:00:00').toLocaleDateString()}</time>
            {' · '}{item.completed ? 'Complete' : 'Open'}
          </p></div>
        </div>
        {canEdit && <div className="flex flex-wrap gap-2">
          <button className={secondary} disabled={busy} onClick={() => setEditing(item.id)}>Edit milestone</button>
          <DeleteAction path={'/milestones/' + item.id} label="Delete milestone"
            message={'Delete "' + item.title + '"? Linked tasks will stay in the project.'} onDone={reload} />
          <button className={item.completed ? secondary : button} disabled={busy} onClick={() => toggle(item)}>{item.completed ? 'Reopen' : 'Mark complete'}</button>
        </div>}
      </article>)}
  </section>;
}

const notificationKinds = {
  assignment: ['Assignment', ClipboardList],
  deadline: ['Deadline', CalendarClock],
  progress: ['Progress', TrendingUp],
  review: ['Work review', MessageSquare],
  announcement: ['Announcement', Megaphone],
  onboarding: ['Onboarding', Users],
  calendar: ['Calendar reminder', BellRing],
};

function notificationKind(item) {
  if (item.category && notificationKinds[item.category]) return notificationKinds[item.category];
  if (item.href.startsWith('/announcements') || item.href.includes('&tab=updates#')) return notificationKinds.announcement;
  if (item.href.startsWith('/submission/')) return notificationKinds.review;
  if (item.href === '/admins' || item.href === '/team') return notificationKinds.onboarding;
  if (item.eventKey.startsWith('milestone:') || item.eventKey.startsWith('task:') || /deadline changed:/i.test(item.title)) return notificationKinds.deadline;
  if (item.title.startsWith('Progress updated:')) return notificationKinds.progress;
  if (/assign(?:ment|ed):/i.test(item.title)) return notificationKinds.assignment;
  return ['Workspace', Bell];
}

export function Notifications() {
  const api = useApi();
  const navigate = useNavigate();
  const { busy, run } = useAction();
  const [view, setView] = useState('all');
  const [cursors, setCursors] = useState([]);
  const query = new URLSearchParams({ view });
  if (cursors.length) query.set('cursor', cursors.at(-1));
  const resource = useResource('/notifications?' + query, { pollMs: 30_000 });
  async function read(id) {
    await api('/notifications/read', { method: 'PATCH', body: id ? { id } : {} });
    resource.refresh();
    window.dispatchEvent(new Event('workspace-notifications-read'));
    if (!id && view === 'unread') setCursors([]);
  }
  function changeView(nextView) {
    setView(nextView);
    setCursors([]);
  }

  const groups = new Map();
  for (const item of resource.data?.rows ?? []) {
    const date = new Date(item.createdAt).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    if (!groups.has(date)) groups.set(date, []);
    groups.get(date).push(item);
  }

  return <section className="space-y-4">
    <Heading>Notifications</Heading>
    <div className={card + ' inbox p-0 sm:p-0'}>
      <div className="inbox-toolbar">
        <div className="flex items-center flex-wrap gap-2" aria-label="Filter notifications">
          <button className={view === 'all' ? button : secondary} aria-pressed={view === 'all'} onClick={() => changeView('all')}>All</button>
          <button className={view === 'unread' ? button : secondary} aria-pressed={view === 'unread'} onClick={() => changeView('unread')}>Unread</button>
          {resource.data && <span className={muted + ' ml-1'}>{resource.data.unread} unread</span>}
        </div>
        {resource.data?.unread > 0 && <button className={secondary} disabled={busy} onClick={() => void run(() => read())}><Check size={16} /> Mark all as read</button>}
      </div>
      {resource.error && <div className="p-4"><LoadError error={resource.error} retry={resource.refresh} /></div>}
      {!resource.error && !resource.data && <p role="status" className={muted + ' p-5'}>Loading notifications…</p>}
      {resource.data?.rows.length === 0 && <p className={muted + ' p-5'}>{view === 'unread' ? 'No unread notifications' : 'No notifications yet'}</p>}
      {[...groups].map(([date, items]) => <section key={date}>
        <h2 className="inbox-date">{date}</h2>
        <ul>
          {items.map(item => {
            const [category, Icon] = notificationKind(item);
            return <li key={item.id} className={'inbox-row ' + (item.readAt ? '' : 'inbox-unread')}>
              <span className="feature-icon" aria-hidden="true"><Icon size={17} /></span>
              <div className="min-w-0">
                <Link className={'inbox-link ' + (item.readAt ? '' : 'font-semibold')} to={item.href} onClick={event => {
                  if (item.readAt || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
                  event.preventDefault();
                  if (!busy) void run(async () => { await read(item.id); navigate(item.href); });
                }}>{item.title}<ArrowUpRight size={14} aria-hidden="true" /></Link>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-1">
                  <span className="feature-pill">{category}</span>
                  {!item.readAt && <span className="inbox-state">Unread</span>}
                </div>
              </div>
              <time className={muted + ' inbox-time'} dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</time>
              {!item.readAt && <button className={secondary + ' inbox-action'} disabled={busy} title="Mark as read" aria-label={'Mark as read: ' + item.title}
                onClick={() => void run(() => read(item.id))}><Check size={16} aria-hidden="true" /></button>}
            </li>;
          })}
        </ul>
      </section>)}
      {(cursors.length > 0 || resource.data?.next) && <div className="inbox-toolbar">
        {cursors.length > 0 && <button className={secondary} onClick={() => setCursors(cursors.slice(0, -1))}>Previous page</button>}
        {resource.data?.next && <button className={secondary} onClick={() => setCursors([...cursors, resource.data.next])}>Next page</button>}
      </div>}
    </div>
  </section>;
}

export function TasksPage() {
  const { admin, currentWorkspace } = useWorkspace();
  const [archived, setArchived] = useState(false);
  const archive = useResource(admin && archived ? '/archived-tasks' : null);
  const tasks = currentWorkspace.projects.flatMap(project => project.tasks);
  return <section className="space-y-4">
    <div className="flex flex-wrap justify-between gap-3">
      <Heading>{admin ? 'Tasks & Milestones' : 'My Tasks'}</Heading>
      {admin && <button className={secondary} onClick={() => setArchived(!archived)}>{archived ? 'Show current tasks' : 'Show archived tasks'}</button>}
    </div>
    {archived ? <>
      {archive.error && <LoadError error={archive.error} retry={archive.refresh} />}
      {!archive.error && !archive.data && <p className={muted}>Loading archived tasks…</p>}
      {archive.data?.length === 0 && <p className={muted}>No archived tasks.</p>}
      {archive.data?.map(task => <div key={task.id} className={card}>
        <Link className={link} to={'/taskDetails?id=' + task.id}>{task.title}</Link><p className={muted}>{task.project.name}</p>
      </div>)}
    </> : <>
      <ProjectTasks tasks={tasks} />
      {admin && <div className={card}><h2 className="font-semibold mb-2">Project milestones</h2>
        {currentWorkspace.projects.flatMap(project => project.milestones.map(item => <p className="py-1 text-sm" key={item.id}>
          <Link className={link} to={'/projectsDetail?id=' + project.id + '&tab=milestones'}>{item.title}</Link> · {project.name} · {dateInput(item.due_date)} · {item.completed ? 'Complete' : 'Open'}
        </p>))}
        {!currentWorkspace.projects.some(project => project.milestones.length) && <p className={muted}>No milestones scheduled.</p>}
      </div>}
    </>}
  </section>;
}

export function SubmissionsPage() {
  const { admin } = useWorkspace();
  const [params, setParams] = useSearchParams();
  const status = ['PENDING', 'APPROVED', 'REVISION'].includes(params.get('status')) ? params.get('status') : '';
  const filters = [['', 'All submissions'], ['PENDING', 'Awaiting review'], ['APPROVED', 'Approved'], ['REVISION', 'Revision requested']];
  return <section className="space-y-4"><Heading>{admin ? 'Work Submissions' : 'My Submissions'}</Heading>
    <div className={card + ' flex flex-wrap gap-2'} aria-label="Review status">
      {filters.map(([value, label]) => <button key={value} type="button" aria-pressed={status === value}
        className={status === value ? button : secondary} onClick={() => setParams(value ? { status: value } : {})}>{label}</button>)}
    </div>
    <SubmissionFeed key={status} status={status} />
  </section>;
}
export function SubmissionDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const resource = useResource('/submissions/' + encodeURIComponent(id));
  if (resource.error) return <LoadError error={resource.error} retry={resource.refresh} />;
  if (!resource.data) return <p className={muted}>Loading submission…</p>;
  return <section className="space-y-4"><Heading>Submission details</Heading>
    <SubmissionCard item={resource.data} refresh={resource.refresh} onWithdraw={() => navigate('/submissions')} showLocation />
    <Link className={link + ' inline-block mt-3'} to="/submissions">All visible submissions</Link>
  </section>;
}

export function SearchPage() {
  const [params] = useSearchParams();
  const q = (params.get('q') || '').trim().toLowerCase();
  const { currentWorkspace } = useWorkspace();
  const projects = q ? currentWorkspace.projects.filter(project => (project.name + ' ' + project.description).toLowerCase().includes(q)) : [];
  const tasks = q ? currentWorkspace.projects.flatMap(project => project.tasks).filter(task => (task.title + ' ' + task.description).toLowerCase().includes(q)) : [];
  return <section className="space-y-3">
    <Heading detail={q ? 'Results for “' + q + '”' : 'Enter a search term in the top bar.'}>Search</Heading>
    {q && !projects.length && !tasks.length && <p className={muted}>No matching projects or tasks.</p>}
    {projects.map(project => <p key={project.id} className={card}><Link className={link} to={'/projectsDetail?id=' + project.id}>{project.name}</Link> · Project</p>)}
    {tasks.map(task => <p key={task.id} className={card}><Link className={link} to={'/taskDetails?id=' + task.id}>{task.title}</Link> · Task</p>)}
  </section>;
}
