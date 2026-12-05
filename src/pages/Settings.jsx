import { ArrowUpRight, Bell, BriefcaseBusiness, CalendarClock, ClipboardList, Megaphone, MessageSquare, TrendingUp, Trash2, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAction, useApi, useResource, useWorkspace } from '../app/api';
import { button, card, Field, Heading, input, LoadError, muted, secondary, words } from '../app/ui';

const categories = [
  ['assignment', ClipboardList, 'Assignments', 'Project and task assignments'],
  ['deadline', CalendarClock, 'Deadlines', 'Changed deadlines, upcoming milestones, and overdue work'],
  ['progress', TrendingUp, 'Progress', 'Employee updates and blockers'],
  ['review', MessageSquare, 'Work reviews', 'Submissions, feedback, and revision requests'],
  ['announcement', Megaphone, 'Announcements', 'Workspace announcements and project updates'],
  ['onboarding', Users, 'Onboarding', 'Invitation expiry and new account activity'],
];

export function Settings() {
  const resource = useResource('/settings');
  const api = useApi();
  const { reload } = useWorkspace();
  const { busy, run } = useAction();
  if (resource.error) return <LoadError error={resource.error} retry={resource.refresh} />;
  if (!resource.data) return <p className={muted}>Loading workspace settings…</p>;
  const settings = resource.data;
  return <section className="min-w-0 space-y-5">
    <Heading>Workspace settings</Heading>
    <div className={card + ' settings-banner'}>
      <div className="flex items-center gap-4 min-w-0">
        <span className="feature-icon"><BriefcaseBusiness size={21} aria-hidden="true" /></span>
        <div className="min-w-0">
          <h2 className="text-xl font-semibold wrap-anywhere">{settings.name}</h2>
          <p className={muted}>{settings.alerts.length} of {categories.length} notification categories enabled</p>
        </div>
      </div>
      <Link className={secondary + ' shrink-0'} to="/trash"><Trash2 size={16} /> Open Trash <ArrowUpRight size={14} aria-hidden="true" /></Link>
    </div>
    <form className="space-y-4" onSubmit={event => {
      event.preventDefault();
      const values = new FormData(event.currentTarget);
      void run(async () => {
        await api('/settings', { method: 'PATCH', body: {
          name: values.get('name'), reminderDays: Number(values.get('reminderDays')), alerts: values.getAll('alerts'),
        } });
        await reload();
        resource.refresh();
      }, 'Workspace settings saved');
    }}>
      <div className="settings-grid">
        <section className={card + ' space-y-5'}>
          <h2 className="font-semibold text-lg">General</h2>
          <Field label="Company name"><input className={input} name="name" defaultValue={settings.name} maxLength={160} required /></Field>
          <Field label="Deadline reminder lead time in days"><input className={input} name="reminderDays" type="number" min="0" max="30" defaultValue={settings.reminderDays} required /></Field>
        </section>
        <section className={card}>
          <fieldset className="space-y-2">
            <legend className="font-semibold text-lg mb-3 flex items-center gap-2"><Bell size={18} aria-hidden="true" /> In-app notifications</legend>
            {categories.map(([key, Icon, label, description]) => <label key={key} className="settings-toggle">
              <Icon size={17} className="settings-toggle-icon" aria-hidden="true" />
              <span className="min-w-0"><span className="block text-sm font-medium">{label}</span><span className={muted}>{description}</span></span>
              <input type="checkbox" name="alerts" value={key} defaultChecked={settings.alerts.includes(key)} />
            </label>)}
          </fieldset>
        </section>
      </div>
      <div className="flex justify-end"><button className={button} disabled={busy}>{busy ? 'Saving…' : 'Save settings'}</button></div>
    </form>
  </section>;
}

export function Profile() {
  const api = useApi();
  const { user, reload } = useWorkspace();
  const { busy, run } = useAction();
  return <section className="space-y-5">
    <Heading>My profile</Heading>
    <aside className={card + ' profile-overview'}>
      <div className="flex items-center gap-4 min-w-0">
        <div className="profile-avatar shrink-0" aria-hidden="true">{user.name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase()}</div>
        <div className="min-w-0"><h2 className="text-xl font-semibold wrap-anywhere">{user.name}</h2><p className={muted + ' wrap-anywhere'}>{user.email}</p></div>
      </div>
      <dl className="profile-facts text-sm">
        <div><dt className={muted}>Workspace role</dt><dd>{words(user.role)}</dd></div>
        <div><dt className={muted}>Job title</dt><dd>{user.jobTitle || 'Unassigned'}</dd></div>
        <div><dt className={muted}>Team</dt><dd>{user.team || 'Unassigned'}</dd></div>
        <div><dt className={muted}>Member since</dt><dd><time dateTime={user.createdAt}>{new Date(user.createdAt).toLocaleDateString()}</time></dd></div>
      </dl>
    </aside>
    <form key={JSON.stringify([user.id, user.name, user.phone, user.location, user.bio])} className={card + ' space-y-4'} onSubmit={event => {
      event.preventDefault();
      const fields = new FormData(event.currentTarget);
      void run(async () => {
        await api('/profile', { method: 'PATCH', body: Object.fromEntries(fields) });
        await reload();
      }, 'Profile saved');
    }}>
      <h2 className="text-lg font-semibold">Personal details</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Display name"><input className={input} name="name" autoComplete="name" defaultValue={user.name} maxLength={160} required /></Field>
        <Field label="Phone number (optional)"><input className={input} name="phone" type="tel" autoComplete="tel" defaultValue={user.phone} maxLength={32} /></Field>
        <div className="sm:col-span-2"><Field label="Location (optional)"><input className={input} name="location" autoComplete="address-level2" defaultValue={user.location} maxLength={100} placeholder="City or region" /></Field></div>
        <div className="sm:col-span-2"><Field label="Short bio (optional)"><textarea className={input} name="bio" rows={3} defaultValue={user.bio} maxLength={500} /></Field></div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className={muted}>Your phone, location, and bio are private to your profile.</p>
        <button className={button} disabled={busy}>Save profile</button>
      </div>
    </form>
  </section>;
}
