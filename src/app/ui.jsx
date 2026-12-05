export const input = 'workspace-input w-full rounded border border-zinc-300 dark:border-zinc-700 dark:bg-zinc-900 px-3 py-2 text-sm';
export const button = 'workspace-button inline-flex items-center justify-center gap-2 px-4 py-2 text-sm disabled:opacity-50';
export const secondary = 'workspace-secondary inline-flex items-center justify-center gap-2 rounded border border-zinc-300 dark:border-zinc-700 px-3 py-2 text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-50';
export const card = 'surface min-w-0 p-4 sm:p-5';
export const link = 'text-blue-700 dark:text-blue-400 hover:underline break-words';
export const muted = 'workspace-muted text-sm text-zinc-600 dark:text-zinc-400';
export const dateInput = date => date?.slice(0, 10) || '';
export const dateTime = date => new Date(date).toLocaleString();
export const today = () => new Date().toISOString().slice(0, 10);
export const overdue = task => !task.readOnly && task.status !== 'DONE' && task.due_date && dateInput(task.due_date) < today();
export const words = value => ({ TODO: 'To Do', IN_PROGRESS: 'In Progress', DONE: 'Done', PENDING: 'Awaiting review',
  APPROVED: 'Approved', REVISION: 'Revision requested', ADMIN: 'Admin', EMPLOYEE: 'Employee' })[value] || value.toLowerCase().replaceAll('_', ' ');
export const statuses = ['TODO', 'IN_PROGRESS', 'DONE'];

export function Heading({ children, detail }) {
  return <header className="mb-5"><h1 className="text-xl sm:text-2xl font-semibold">{children}</h1>{detail && <p className={muted}>{detail}</p>}</header>;
}

export function Field({ label, children }) {
  return <label className="grid min-w-0 content-start gap-2 text-sm"><span className="font-medium leading-snug">{label}</span>{children}</label>;
}

export function LoadError({ error, retry }) {
  return <div role="alert" className={card}><p>{error.message}</p>{retry && <button className={secondary + ' mt-2'} onClick={retry}>Retry</button>}</div>;
}

export function ProgressBar({ value, label }) {
  return <div className="space-y-1 text-sm">
    <div className="flex justify-between gap-3"><span>{label}</span><strong>{value}%</strong></div>
    <progress className="w-full h-2 accent-blue-600" value={value} max={100} aria-label={label} />
  </div>;
}
