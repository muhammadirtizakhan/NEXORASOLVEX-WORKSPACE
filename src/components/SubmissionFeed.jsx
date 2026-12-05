import { uploadDraft } from '../app/direct-upload';
import { DeleteAction } from './DeleteAction';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, FileDown, Link2, MessageCircle } from 'lucide-react';
import { useAction, useApi, useResource, useWorkspace } from '../app/api';
import { button, card, dateTime, Field, input, link, LoadError, muted, secondary, words } from '../app/ui';

function FileLink({ file }) {
  const api = useApi();
  const { busy, run } = useAction();
  return <a href={'/api/files/' + file.id} onClick={event => {
    event.preventDefault();
    if (busy) return;
    void run(async () => {
      const blob = await api('/files/' + file.id, { download: true });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = file.name;
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
    });
  }} className={link + ' flex items-center gap-2 text-sm'}><FileDown size={15} className="shrink-0" /><span className="wrap-anywhere min-w-0">{file.name} ({Math.ceil(file.size / 1024)} KB)</span></a>;
}

function Feedback({ item, refresh }) {
  const { admin } = useWorkspace();
  const api = useApi();
  const { busy, run } = useAction();
  const [text, setText] = useState('');
  const [decision, setDecision] = useState('');
  return <form className="space-y-3" onSubmit={event => {
    event.preventDefault();
    void run(async () => {
      await api('/submissions/' + item.id + '/feedback', { method: 'POST', body: { text, ...(decision ? { decision } : {}) } });
      setText('');
      setDecision('');
      refresh();
    }, 'Feedback posted');
  }}>
    <Field label={admin ? 'Feedback' : 'Reply to feedback'}>
      <textarea className={input} value={text} onChange={e => setText(e.target.value)} rows={2} maxLength={10000} required />
    </Field>
    {admin && <Field label="Review decision"><select className={input} value={decision} onChange={e => setDecision(e.target.value)}>
      <option value="">Comment only</option><option value="APPROVED">Approve work</option><option value="REVISION">Request revision</option>
    </select></Field>}
    <button className={button} disabled={busy}>{admin ? 'Post feedback' : 'Post reply'}</button>
  </form>;
}

export function SubmissionCard({ item, refresh, onWithdraw = refresh, compact = false, showLocation = false }) {
  const { admin, user } = useWorkspace();
  const title = showLocation ? item.task.title : 'Work update';
  return <article className={card + ' submission-card'} id={item.id}>
    <header className="submission-header">
      <div className="min-w-0">
        {showLocation && <p className={muted + ' wrap-anywhere'}>{item.task.project.name}</p>}
        <h3 className="text-lg font-semibold wrap-anywhere"><Link className="hover:underline" to={'/submission/' + item.id}>{title}</Link></h3>
        <p className={muted + ' submission-meta'}>
          <span className="wrap-anywhere">{item.user.name}</span><time dateTime={item.createdAt}>{dateTime(item.createdAt)}</time>
        </p>
      </div>
      <div className="flex items-center gap-2 flex-wrap">
        <span className="workflow-status" data-status={item.status}>{words(item.status)}</span>
        {!compact && !admin && item.user.id === user.id && item.status === 'PENDING' &&
          <DeleteAction path={'/submissions/' + item.id + '/withdraw'} method="PATCH" label="Withdraw submission"
            message="Withdraw this submission from the review queue?" onDone={onWithdraw} />}
      </div>
    </header>
    {compact ? <>
      {item.text && <p className="mt-3 line-clamp-3 wrap-anywhere text-sm">{item.text}</p>}
      {item.comments.length > 0 && <p className={muted + ' mt-2 wrap-anywhere'}>Latest feedback · {item.comments.at(-1).text.slice(0, 140)}</p>}
    </> : <div className="submission-columns">
      <div className="min-w-0 space-y-3">
        {item.text && <section className="work-panel">
          <h4>Progress note</h4><p className="whitespace-pre-wrap wrap-anywhere text-sm">{item.text}</p>
        </section>}
        {(item.links.length > 0 || item.attachments.length > 0) && <section className="work-panel">
          <h4>Links and attachments</h4>
          <ul className="space-y-2">
            {item.links.map((url, index) => <li key={index}>
              <a className={link + ' work-resource'} href={url} target="_blank" rel="noopener noreferrer">
                <Link2 size={15} className="shrink-0" /><span className="wrap-anywhere min-w-0">{url}</span><ArrowUpRight size={13} className="shrink-0" aria-hidden="true" />
              </a>
            </li>)}
            {item.attachments.map(file => <li className="work-resource" key={file.id}><FileLink file={file} /></li>)}
          </ul>
        </section>}
      </div>
      <section className="work-panel">
        <h4 className="flex items-center gap-2"><MessageCircle size={16} aria-hidden="true" /> Feedback</h4>
        {item.comments.length === 0 && <p className={muted}>No feedback yet.</p>}
        {item.comments.length > 0 && <ol className="feedback-thread">
          {item.comments.map(comment => <li key={comment.id}>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
              <strong className="wrap-anywhere">{comment.user.name}</strong>
              <time className={muted} dateTime={comment.createdAt}>{dateTime(comment.createdAt)}</time>
              {comment.decision && <span className="workflow-status" data-status={comment.decision}>{words(comment.decision)}</span>}
            </div>
            <p className="mt-1 whitespace-pre-wrap wrap-anywhere text-sm">{comment.text}</p>
          </li>)}
        </ol>}
        {(admin || item.comments.length > 0) && <div className="feedback-actions"><Feedback item={item} refresh={refresh} /></div>}
      </section>
    </div>}
  </article>;
}

function SubmissionForm({ taskId, refresh }) {
  const rules = useResource('/upload-rules');
  const { busy, run } = useAction();
  const api = useApi();
  if (rules.error) return <LoadError error={rules.error} retry={rules.refresh} />;
  if (!rules.data) return <p className={muted}>Loading upload limits…</p>;
  return <form className={card + ' space-y-3'} onSubmit={event => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const files = data.getAll('files').filter(file => file.name);
    data.delete('files');
    void run(async () => {
      if (files.length > rules.data.maxFiles || files.some(file => file.size > rules.data.maxMB * 1024 * 1024)) {
        throw new Error('The selected files exceed the configured count or size limit.');
      }
      const path = '/tasks/' + taskId + '/submissions';
      if (rules.data.direct) {
        const draft = await uploadDraft(api, path, files);
        await api(path, { method: 'POST', body: { ...Object.fromEntries(data), ...draft } });
      } else {
        for (const file of files) data.append('files', file);
        await api(path, { method: 'POST', body: data });
      }
      form.reset();
      refresh();
    }, 'Work submitted');
  }}>
    <h3 className="font-medium">Submit a work update</h3>
    <div className="submission-form-fields"><Field label="Progress note"><textarea className={input} rows={3} name="text" maxLength={10000} /></Field>
    <Field label="Links, one per line"><textarea className={input} name="links" rows={2} maxLength={16384} /></Field>
    <Field label={'Attachments, up to ' + rules.data.maxFiles + ' files · ' + rules.data.maxMB + ' MB each'}>
      <input className={input} type="file" name="files" multiple accept={rules.data.types.join(',')} />
    </Field></div>
    <button className={button} disabled={busy}>{busy ? 'Uploading…' : 'Submit work'}</button>
  </form>;
}

export function SubmissionFeed({ taskId, canSubmit = false, compact = false, status = "" }) {
  const [cursors, setCursors] = useState([]);
  const params = new URLSearchParams();
  if (taskId) params.set('taskId', taskId);
  if (status) params.set('status', status);
  if (cursors.length) params.set('cursor', cursors.at(-1));
  const resource = useResource('/submissions?' + params.toString());
  const refresh = () => { setCursors([]); resource.refresh(); };
  const rows = compact ? resource.data?.rows.slice(0, 3) : resource.data?.rows;
  return <section className="space-y-4">
    {taskId && <h2 className="text-lg font-semibold">Work submissions</h2>}
    {canSubmit && <SubmissionForm taskId={taskId} refresh={refresh} />}
    {resource.error && <LoadError error={resource.error} retry={resource.refresh} />}
    {!resource.error && !resource.data && <p className={muted}>Loading submissions…</p>}
    {rows?.length === 0 && <p className={muted}>No work submissions yet.</p>}
    {rows?.map(item => <SubmissionCard key={item.id} item={item} refresh={resource.refresh} onWithdraw={refresh} compact={compact} showLocation={!taskId} />)}
    {!compact && <div className="flex gap-2">
      {cursors.length > 0 && <button className={secondary} onClick={() => setCursors(cursors.slice(0, -1))}>Previous page</button>}
      {resource.data?.next && <button className={secondary} onClick={() => setCursors([...cursors, resource.data.next])}>Next page</button>}
    </div>}
  </section>;
}
