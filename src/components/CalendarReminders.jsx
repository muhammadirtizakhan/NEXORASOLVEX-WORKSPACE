import { useEffect, useState } from 'react';
import { format, isSameDay } from 'date-fns';
import { BellPlus } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { useAction, useApi } from '../app/api';
import { button, card, dateTime, Field, input, LoadError, muted, secondary } from '../app/ui';

function ReminderForm({ item, selectedDate, busy, save, close }) {
  const now = new Date();
  const nextHour = new Date(Math.ceil((Date.now() + 60_000) / 3_600_000) * 3_600_000);
  const initial = item ? new Date(item.dueAt) : new Date(selectedDate);
  if (!item) {
    initial.setHours(9, 0, 0, 0);
    if (initial <= now) initial.setTime(+nextHour);
  }
  return <form className="space-y-3" onSubmit={event => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    save({ title: form.get('title'), dueAt: new Date(form.get('dueAt')).toISOString() });
  }}>
    <Field label="Reminder title"><input className={input} maxLength={160} name="title" defaultValue={item?.title} required /></Field>
    <Field label="Date and time (your local time)"><input className={input} type="datetime-local" name="dueAt" defaultValue={format(initial, "yyyy-MM-dd'T'HH:mm")} required /></Field>
    <div className="flex gap-2">
      <button className={button} disabled={busy}>{item ? 'Save changes' : 'Save reminder'}</button>
      <button className={secondary} type="button" disabled={busy} onClick={close}>Cancel</button>
    </div>
  </form>;
}

export default function CalendarReminders({ project, reminders, selectedDate, onSelectDate }) {
  const api = useApi();
  const { busy, run } = useAction();
  const { hash } = useLocation();
  const [draft, setDraft] = useState(null);
  const [removing, setRemoving] = useState(null);
  const base = '/projects/' + project.id + '/reminders';
  const { data, refresh, error } = reminders;
  useEffect(() => {
    if (data && hash.startsWith('#reminder-')) document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'center' });
  }, [data, hash]);
  function save(fields) {
    void run(async () => {
      await api(draft.id ? base + '/' + draft.id : base, { method: draft.id ? 'PATCH' : 'POST', body: fields });
      onSelectDate(new Date(fields.dueAt));
      setDraft(null);
      refresh();
    }, draft.id ? 'Reminder updated' : 'Reminder scheduled');
  }
  function remove(id) {
    void run(async () => {
      await api(base + '/' + id, { method: 'DELETE' });
      if (draft?.id === id) setDraft(null);
      setRemoving(null);
      refresh();
    }, 'Reminder removed');
  }

  return <section className={card + ' space-y-4'}>
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h3 className="text-lg font-semibold">My reminders</h3>
        <p className={muted}>Get a private notification at the scheduled time.</p></div>
      {!project.archivedAt && !draft && <button type="button" className={button} onClick={() => setDraft({})}><BellPlus size={16} /> Add reminder</button>}
    </div>
    {draft && <ReminderForm key={draft.id || 'new'} item={draft.id ? draft : null} selectedDate={selectedDate} save={save} close={() => setDraft(null)} busy={busy} />}
    {error && <LoadError error={error} retry={refresh} />}
    {!error && !data && <p className={muted}>Loading reminders…</p>}
    {data?.scheduled.length === 0 && <p className={muted}>No reminders scheduled.</p>}
    {data?.scheduled.map(item => <article key={item.id} id={'reminder-' + item.id}
      className={'reminder-row ' + (isSameDay(selectedDate, item.dueAt) ? 'reminder-selected' : '')}>
      <div className="min-w-0"><h4 className="font-medium break-words">{item.title}</h4><p className={muted}>
        <time dateTime={item.dueAt}>{dateTime(item.dueAt)}</time>{project.archivedAt && ' · Paused while archived'}
      </p></div>
      {removing === item.id ? <div className="flex flex-wrap items-center gap-2">
        <button className={secondary} disabled={busy} onClick={() => remove(item.id)}>Confirm removal</button>
        <button className={secondary} disabled={busy} onClick={() => setRemoving(null)}>Cancel</button>
      </div> : <div className="flex flex-wrap gap-2">
        <button className={secondary} disabled={busy} onClick={() => onSelectDate(new Date(item.dueAt))}>Show day</button>
        {!project.archivedAt && <button className={secondary} disabled={busy} onClick={() => setDraft(item)}>Edit</button>}
        <button className={secondary} disabled={busy} onClick={() => setRemoving(item.id)}>Remove</button>
      </div>}
    </article>)}
    {data?.sent.length > 0 && <div className="space-y-2">
      <h4 className="text-sm font-semibold">Recently sent</h4>
      {data.sent.map(item => <article key={item.id} id={'reminder-' + item.id} className="reminder-row">
        <div className="min-w-0"><p className="text-sm font-medium break-words">{item.title}</p><p className={muted}><time dateTime={item.firedAt}>{dateTime(item.firedAt)}</time></p></div>
        <span className="feature-pill">Sent</span>
      </article>)}
    </div>}
  </section>;
}
