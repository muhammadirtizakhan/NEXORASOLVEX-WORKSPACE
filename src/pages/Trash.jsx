import { useState } from 'react';
import { RotateCcw, Trash2 } from 'lucide-react';
import { useAction, useApi, useResource, useWorkspace } from '../app/api';
import { card, dateTime, Field, Heading, input, LoadError, muted, secondary } from '../app/ui';

function TrashEntry({ item, type, refresh }) {
  const [confirming, setConfirming] = useState(false);
  const [confirmation, setConfirmation] = useState('');
  const api = useApi();
  const { reload } = useWorkspace();
  const { busy, run } = useAction();
  const path = '/' + type + 's/' + item.id;
  const name = item.name ?? item.title;
  async function changed() {
    refresh();
    await reload();
  }
  return <article className={card + ' space-y-3'}>
    <div className="flex justify-between items-start flex-wrap gap-3">
      <div className="min-w-0 space-y-1">
        <h3 className="font-semibold wrap-anywhere">{name}</h3>
        <p className={muted}>{item.project?.name && item.project.name + ' · '}Moved <time dateTime={item.deletedAt}>{dateTime(item.deletedAt)}</time></p>
        <p className={muted}>{Object.entries(item._count).map(([label, count]) => count + ' ' + label).join(' · ')}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button className={secondary} disabled={busy} onClick={() => void run(async () => {
          await api(path + '/restore', { method: 'PATCH' });
          await changed();
        }, 'Restored from Trash')}><RotateCcw size={15} /> Restore</button>
        <button className={secondary + ' danger-action'} disabled={busy} onClick={() => setConfirming(value => !value)}>
          <Trash2 size={15} /> Delete permanently
        </button>
      </div>
    </div>
    {confirming && <form className="work-panel space-y-3" onSubmit={event => {
      event.preventDefault();
      if (confirmation !== name) return;
      void run(async () => {
        await api('/trash' + path, { method: 'DELETE', body: { confirmation } });
        await changed();
      }, 'Permanently deleted');
    }}>
      <p className="text-sm font-medium wrap-anywhere">Permanently remove this {type} and its related records and attachments.</p>
      <Field label={'Type ' + name + ' to confirm'}><input className={input} value={confirmation} autoComplete="off" onChange={event => setConfirmation(event.target.value)} required /></Field>
      <button className={secondary + ' danger-action'} disabled={busy || confirmation !== name}>Confirm permanent deletion</button>
    </form>}
  </article>;
}

export default function Trash() {
  const resource = useResource('/trash');
  return <section className="space-y-5">
    <Heading detail="Restore a deleted item or permanently remove it.">Trash</Heading>
    {resource.error && <LoadError error={resource.error} retry={resource.refresh} />}
    {!resource.error && !resource.data && <p role="status" className={muted}>Loading Trash…</p>}
    {resource.data && [['Projects', 'project', resource.data.projects], ['Tasks', 'task', resource.data.tasks]].map(([label, type, rows]) =>
      <section className="space-y-3" key={type}>
        <h2 className="font-semibold text-lg">{label}</h2>
        {rows.length === 0 && <p className={card + ' ' + muted}>No deleted {label.toLowerCase()}.</p>}
        {rows.map(item => <TrashEntry key={item.id} item={item} type={type} refresh={resource.refresh} />)}
      </section>)}
  </section>;
}
