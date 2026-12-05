import { uploadDraft } from '../app/direct-upload';
import { DeleteAction } from '../components/DeleteAction';
import { useEffect, useRef, useState } from 'react';
import { ImagePlus, Maximize2, Megaphone, Plus, X } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAction, useApi, useResource, useWorkspace } from '../app/api';
import { button, card, dateTime, Field, Heading, input, link, LoadError, muted, secondary } from '../app/ui';

function ImagePreview({ file }) {
  const ref = useRef(null);
  useEffect(() => {
    const image = ref.current;
    const url = URL.createObjectURL(file);
    image.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return <img className="announcement-thumbnail object-cover" ref={ref} alt={file.name} />;
}

function AnnouncementImage({ itemId, image }) {
  const api = useApi();
  const container = useRef(null);
  const dialog = useRef(null);
  const [visible, setVisible] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(null);
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setVisible(true);
        observer.disconnect();
      }
    }, { rootMargin: '160px' });
    observer.observe(container.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!visible) return;
    const controller = new AbortController();
    let url;
    api('/announcements/' + itemId + '/images/' + image.id, { download: true, signal: controller.signal })
      .then(blob => {
        if (controller.signal.aborted) return;
        url = URL.createObjectURL(blob);
        setResult({ url, attempt });
      })
      .catch(() => { if (!controller.signal.aborted) setResult({ attempt }); });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [api, itemId, image.id, attempt, visible]);
  const ready = result?.attempt === attempt;
  return <div className="min-w-0" ref={container}>
    {ready && result.url ? <>
      <button type="button" className="announcement-thumbnail announcement-open" aria-label={'View ' + image.name} onClick={() => dialog.current.showModal()}>
        <img src={result.url} alt={image.name} />
        <span aria-hidden="true"><Maximize2 size={15} /></span>
      </button>
      <dialog className="image-dialog" ref={dialog} aria-label={image.name} onClick={event => {
        if (event.target === event.currentTarget) dialog.current.close();
      }}>
        <div className="surface image-dialog-content">
          <div className="flex items-center justify-between gap-3">
            <p className="break-all text-sm">{image.name}</p>
            <button className={secondary} type="button" aria-label="Close image" onClick={() => dialog.current.close()}><X size={18} /></button>
          </div>
          <img src={result.url} alt={image.name} />
        </div>
      </dialog>
    </> : <div className="announcement-thumbnail grid place-content-center text-center px-2">
      {ready ? <button className={secondary} onClick={() => setAttempt(attempt + 1)}>Retry image</button> : <span className={muted}>Loading image…</span>}
    </div>}
  </div>;
}

function Composer({ projectId, projects, onPublished, onClose }) {
  const { busy, run } = useAction();
  const api = useApi();
  const rules = useResource('/announcement-image-rules');
  const [images, setImages] = useState([]);
  const [error, setError] = useState('');
  function selectImages(event) {
    const selected = [...event.target.files];
    event.target.value = '';
    if (!selected.length) return;
    const next = [...images, ...selected];
    if (next.length > rules.data.maxFiles) return setError('Choose up to ' + rules.data.maxFiles + ' images.');
    if (selected.some(file => !rules.data.types.includes(file.type) || !file.size || file.size > rules.data.maxMB * 1024 * 1024)) {
      return setError('Each image must be a supported format and under ' + rules.data.maxMB + ' MB.');
    }
    setError('');
    setImages(next);
  }
  return <form className={card + ' announcement-composer space-y-4'} onSubmit={event => {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    fields.set('projectId', projectId || fields.get('projectId') || '');
    void run(async () => {
      let body = { ...Object.fromEntries(fields), projectId: fields.get('projectId') || null };
      if (rules.data?.direct) {
        body = { ...body, ...await uploadDraft(api, '/announcements', images) };
      } else if (images.length) {
        images.forEach(image => fields.append('images', image));
        body = fields;
      }
      await api('/announcements', { method: 'POST', body });
      onPublished();
    }, 'Announcement published');
  }}>
    <h2 className="text-lg font-semibold">New announcement</h2>
    {!projectId && <Field label="Audience"><select className={input} name="projectId">
      <option value="">Entire workspace</option>{projects.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}
    </select></Field>}
    <Field label="Title"><input className={input} name="title" maxLength={160} required /></Field>
    <Field label="Message"><textarea className={input} rows={4} name="text" maxLength={10000} required /></Field>
    {rules.error && <LoadError error={rules.error} retry={rules.refresh} />}
    {rules.data?.types.length > 0 && <label className="announcement-drop flex flex-wrap gap-3 items-center rounded-xl p-4">
      <ImagePlus size={20} aria-hidden="true" />
      <span className="flex-1 min-w-32"><span className="block text-sm font-medium">Add images</span>
        <span className={muted}>{rules.data.types.map(type => type.split('/')[1].toUpperCase()).join(', ')} · Up to {rules.data.maxFiles} images, {rules.data.maxMB} MB each</span></span>
      <input type="file" className="w-full text-sm sm:w-auto" accept={rules.data.types.join(',')} multiple disabled={busy} onChange={selectImages} />
    </label>}
    {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
    {images.length > 0 && <div className="announcement-gallery">
      {images.map((image, index) => <div className="relative min-w-0" key={image.name + '-' + index}>
        <ImagePreview file={image} />
        <button type="button" className="announcement-remove" aria-label={'Remove ' + image.name} disabled={busy} onClick={() => {
          setError('');
          setImages(images.filter((_, position) => position !== index));
        }}><X size={16} /></button>
      </div>)}
    </div>}
    <div className="flex gap-2"><button className={button} disabled={busy}>{busy ? 'Publishing…' : 'Publish update'}</button>
      <button className={secondary} type="button" disabled={busy} onClick={onClose}>Cancel</button></div>
  </form>;
}

export function Announcements({ projectId, compact = false }) {
  const { admin, currentWorkspace } = useWorkspace();
  const { hash, pathname, search } = useLocation();
  const navigate = useNavigate();
  const targetId = compact ? '' : hash.slice(1);
  const [cursors, setCursors] = useState([]);
  const pageSize = 12;
  const query = new URLSearchParams({ limit: String(compact ? 3 : pageSize + 1) });
  if (projectId) query.set('projectId', projectId);
  if (cursors.length && !targetId) query.set('cursor', cursors.at(-1));
  const targetPath = '/announcements/' + encodeURIComponent(targetId) + (projectId ? '?projectId=' + encodeURIComponent(projectId) : '');
  const resource = useResource(targetId ? targetPath : '/announcements?' + query);
  const [composing, setComposing] = useState(false);
  useEffect(() => {
    if (resource.data && targetId) document.getElementById(targetId)?.scrollIntoView({ block: 'nearest' });
  }, [resource.data, targetId]);
  const projects = currentWorkspace.projects.filter(project => !project.archivedAt);
  const canPublish = admin && !compact && (!projectId || projects.some(project => project.id === projectId));
  const rows = targetId ? (resource.data && [resource.data]) : resource.data?.slice(0, pageSize);
  return <section className="space-y-4 min-w-0">
    {!compact && <div className="flex flex-wrap justify-between items-start gap-2">
      <Heading>{projectId ? 'Project updates' : 'Announcements'}</Heading>
      {canPublish && !composing && <button className={button} onClick={() => setComposing(true)}><Plus size={16} /> New announcement</button>}
    </div>}
    {targetId && <Link className={secondary} to={pathname + search}>Back to all {projectId ? 'updates' : 'announcements'}</Link>}
    {canPublish && composing && <Composer projectId={projectId} projects={projects} onClose={() => setComposing(false)} onPublished={() => {
      setComposing(false);
      setCursors([]);
      if (targetId) navigate(pathname + search);
      resource.refresh();
    }} />}
    {resource.error && <LoadError error={resource.error} retry={resource.refresh} />}
    {!resource.error && !resource.data && <p className={muted}>Loading announcements…</p>}
    {rows?.length === 0 && <div className={card + ' flex items-center gap-3'}><span className="feature-icon"><Megaphone size={18} /></span>
      <div><h3 className="font-medium">No announcements yet</h3>{canPublish && <p className={muted}>Publish an update to the workspace or a project team.</p>}</div></div>}
    {rows?.map(item => <article className={card + ' announcement-card ' + (!compact && item.images.length ? 'announcement-with-media' : '')} key={item.id} id={item.id}>
      <div className="min-w-0"><header className="flex gap-3 items-start">
        <span className="feature-icon"><Megaphone size={18} /></span>
        <div className="min-w-0 flex-1"><span className="feature-pill">{item.project?.name || 'Company-wide'}</span>
          <h3 className="mt-1 text-lg font-semibold break-words">{compact
            ? <Link className={link} to={'/announcements#' + item.id}>{item.title}</Link> : item.title}</h3>
          <p className={muted}>{item.author?.name && <>{item.author.name} · </>}<time dateTime={item.createdAt}>{dateTime(item.createdAt)}</time></p>
        </div>
      </header>
      <p className={'mt-3 whitespace-pre-wrap wrap-anywhere text-sm leading-relaxed ' + (compact ? 'line-clamp-3' : '')}>{item.text}</p>
      {canPublish && <div className="mt-3"><DeleteAction path={'/announcements/' + item.id} label="Delete announcement"
        message={'Delete "' + item.title + '" and its images?'}
        onDone={() => { if (targetId) navigate(pathname + search); else { setCursors([]); resource.refresh(); } }} /></div>}
      </div>
      {!compact && item.images.length > 0 && <div className={"announcement-gallery announcement-media " + (item.images.length === 1 ? "announcement-single" : "")}>
        {item.images.map(image => <AnnouncementImage key={image.id} itemId={item.id} image={image} />)}
      </div>}
      {compact && item.images.length > 0 && <p className={muted + ' mt-2'}>{item.images.length} {item.images.length === 1 ? 'image' : 'images'}</p>}
    </article>)}
    {!compact && !targetId && <div className="flex gap-2">
      {cursors.length > 0 && <button className={secondary} onClick={() => setCursors(cursors.slice(0, -1))}>Previous page</button>}
      {resource.data?.length > pageSize && <button className={secondary} onClick={() => setCursors([...cursors, rows.at(-1).id])}>Next page</button>}
    </div>}
  </section>;
}
