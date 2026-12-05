import { DeleteAction } from '../components/DeleteAction';
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CalendarIcon, ChevronLeft } from 'lucide-react';
import { useAction, useApi, useResource, useWorkspace } from '../app/api';
import { button, card, dateInput, Field, input, link, LoadError, muted, ProgressBar, secondary, statuses, words } from '../app/ui';
import CreateTaskDialog from '../components/CreateTaskDialog';
import { SubmissionFeed } from '../components/SubmissionFeed';

function ProgressForm({ task, refresh }) {
  const api = useApi();
  const { reload } = useWorkspace();
  const { busy, run } = useAction();
  const [status, setStatus] = useState(task.status);
  const [progress, setProgress] = useState(task.progress);
  const [blocker, setBlocker] = useState(task.blocker);
  return <form className="space-y-3" onSubmit={event => {
    event.preventDefault();
    void run(async () => {
      await api('/tasks/' + task.id + '/progress', { method: 'PATCH', body: { status, progress: Number(progress), blocker } });
      refresh();
      await reload();
    }, 'Progress saved');
  }}>
    <Field label="Task status"><select className={input} value={status} onChange={e => {
      const newStatus = e.target.value;
      setStatus(newStatus);
      if (newStatus === 'DONE') setProgress(100);
      else if (newStatus === 'TODO' || progress === 100) setProgress(0);
    }}>
      {statuses.map(value => <option key={value} value={value}>{words(value)}</option>)}
    </select></Field>
    <Field label="Completion percentage">
      <input className={input} type="number" min="0" max="100" value={progress} onChange={e => {
        setProgress(e.target.value);
        if (Number(e.target.value) === 100) setStatus('DONE');
        else if (status === 'DONE' || (status === 'TODO' && Number(e.target.value) > 0)) setStatus('IN_PROGRESS');
      }} required />
    </Field>
    <Field label="Blocker"><textarea className={input} maxLength={10000} value={blocker} onChange={e => setBlocker(e.target.value)} rows={2} /></Field>
    <button className={button} disabled={busy}>Save progress</button>
  </form>;
}

function TaskContent({ task, refresh }) {
  const navigate = useNavigate();
  const { admin, reload } = useWorkspace();
  const api = useApi();
  const { busy, run } = useAction();
  const [editing, setEditing] = useState(false);
  const readOnly = task.archivedAt || task.project.archivedAt;
  return <div className="space-y-6">
    <div className="task-overview">
      <div className={card + ' space-y-4'}>
        <Link className={link + ' text-sm inline-flex items-center'} to={'/projectsDetail?id=' + task.project.id}><ChevronLeft size={16} />{task.project.name}</Link>
        <h1 className="text-xl font-semibold break-words">{task.title}</h1>
        <div className="flex flex-wrap gap-2 text-xs">
          {[words(task.status), words(task.type), words(task.priority), ...(readOnly ? ['Archived'] : [])].map((label, index) =>
            <span key={index} className="rounded bg-blue-50 dark:bg-blue-950 px-2 py-1 capitalize">{label}</span>)}
        </div>
        {task.description && <p className={muted + ' whitespace-pre-wrap break-words'}>{task.description}</p>}
        <p className={muted}>{task.assignee?.name || 'Unassigned'}</p>
        <p className={muted + ' flex gap-2 items-center'}><CalendarIcon size={16} />{dateInput(task.due_date) || 'No deadline'}</p>
        {task.milestone && <p className={muted}>Milestone · {task.milestone.title} · {dateInput(task.milestone.due_date)}</p>}
        <ProgressBar value={task.progress} label="Task progress" />
        {task.blocker && <p className="text-sm text-amber-700 dark:text-amber-400 whitespace-pre-wrap">Blocked · {task.blocker}</p>}

        {admin && <div className="flex gap-2 flex-wrap">
          <DeleteAction path={'/tasks/' + task.id} label="Delete task" impact
            message={'Move "' + task.title + '" and its work to Trash?'}
            onDone={async () => { await reload(); navigate('/trash'); }} />
          {!readOnly && <button className={secondary} onClick={() => setEditing(true)}>Edit task details</button>}
          {(!readOnly || task.archivedAt) && <button className={secondary} disabled={busy} onClick={() => {
            if (!window.confirm(task.archivedAt ? 'Restore this task?' : 'Archive this task? Its work history is preserved.')) return;
            void run(async () => {
              await api('/tasks/' + task.id + '/archive', { method: 'PATCH', body: { archived: !task.archivedAt } });
              refresh();
              await reload();
            }, task.archivedAt ? 'Task restored' : 'Task archived');
          }}>{task.archivedAt ? 'Restore task' : 'Archive task'}</button>}
        </div>}
      </div>
      {!readOnly && <section className={card + ' space-y-4'}><h2 className="text-lg font-semibold">Update progress</h2>
        <ProgressForm key={task.updatedAt} task={task} refresh={refresh} />
      </section>}
    </div>
    <SubmissionFeed taskId={task.id} canSubmit={!readOnly} />
    {editing && <CreateTaskDialog task={task} projectId={task.project.id} showCreateTask setShowCreateTask={open => { setEditing(open); if (!open) refresh(); }} />}
  </div>;
}

export default function TaskDetails() {
  const [params] = useSearchParams();
  const id = params.get('id') || params.get('taskId');
  const resource = useResource(id ? '/tasks/' + encodeURIComponent(id) : null);
  if (!id) return <p>Select a task from your workspace.</p>;
  if (resource.error) return <LoadError error={resource.error} retry={resource.refresh} />;
  if (!resource.data) return <p role="status">Loading task…</p>;
  return <TaskContent key={id} task={resource.data} refresh={resource.refresh} />;
}
