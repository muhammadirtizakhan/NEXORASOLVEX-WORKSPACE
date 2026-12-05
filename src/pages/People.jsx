import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAction, useApi, useResource, useWorkspace } from '../app/api';
import { button, card, dateTime, Field, Heading, input, link, LoadError, muted, secondary, words } from '../app/ui';
import InviteMemberDialog from '../components/InviteMemberDialog';
import ActivityList from '../components/ActivityList';

function PersonEditor({ user, close }) {
  const api = useApi();
  const { reload } = useWorkspace();
  const { busy, run } = useAction();
  return <form className="space-y-3 mt-3" onSubmit={event => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    void run(async () => {
      await api('/people/' + user.id, { method: 'PATCH', body: values });
      await reload();
      close();
    }, 'Profile saved');
  }}>
    <div className="grid sm:grid-cols-3 gap-3">
      <Field label="Name"><input className={input} name="name" defaultValue={user.name} maxLength={160} required /></Field>
      <Field label="Job title"><input className={input} name="jobTitle" defaultValue={user.jobTitle} maxLength={120} /></Field>
      <Field label="Team"><input className={input} name="team" defaultValue={user.team} maxLength={120} /></Field>
    </div>
    <div className="flex gap-2"><button className={button} disabled={busy}>Save profile</button><button type="button" className={secondary} onClick={close}>Cancel</button></div>
  </form>;
}

function PersonCard({ account, roleManagement, refreshActivity }) {
  const { currentWorkspace, user, reload } = useWorkspace();
  const api = useApi();
  const { busy, run } = useAction();
  const [editing, setEditing] = useState(false);
  const projects = currentWorkspace.projects.filter(project => project.members.some(member => member.user.id === account.id));
  const tasks = currentWorkspace.projects.flatMap(project => project.tasks.filter(task => task.assigneeId === account.id));
  function change(body, question) {
    if (!window.confirm(question)) return;
    void run(async () => {
      await api('/people/' + account.id, { method: 'PATCH', body: { ...body, confirmed: true } });
      await reload();
      refreshActivity();
    }, 'Account access updated');
  }

  return <article className={card + ' space-y-3'}>
    <div className="flex flex-wrap gap-3 items-start justify-between">
      <div className="min-w-0">
        <h3 className="font-semibold break-words">{account.name}</h3><p className={muted + ' break-all'}>{account.email}</p>
        <p className={muted}>{[account.jobTitle, account.team].filter(Boolean).join(' · ')}</p>
      </div>
      <span className="text-xs rounded px-2 py-1 bg-zinc-100 dark:bg-zinc-800">{words(account.role)} · {account.active ? 'Active' : 'Inactive'}</span>
    </div>
    <div className="flex flex-wrap gap-2">
      {!roleManagement && <button className={secondary} onClick={() => setEditing(!editing)}>Edit profile</button>}
      {account.id !== user.id && <>
        {(!roleManagement || account.role === 'ADMIN') && <button className={secondary} disabled={busy} onClick={() =>
          change({ active: !account.active }, account.active ? 'Deactivate this account and block workspace access?' : 'Reactivate this account?')}>
          {account.active ? 'Deactivate' : 'Activate'}
        </button>}
        {roleManagement && (account.role === 'ADMIN' || account.active) && <button className={secondary} disabled={busy} onClick={() => {
          const role = account.role === 'ADMIN' ? 'EMPLOYEE' : 'ADMIN';
          change({ role }, role === 'ADMIN' ? 'Grant this person organization-wide Admin access?' : 'Revoke Admin access and change this account to Employee?');
        }}>{account.role === 'ADMIN' ? 'Revoke Admin' : 'Promote to Admin'}</button>}
      </>}
    </div>
    {editing && <PersonEditor user={account} close={() => { setEditing(false); refreshActivity(); }} />}
    {!roleManagement && <details className="text-sm">
      <summary className="cursor-pointer">{projects.length} projects · {tasks.length} assigned tasks</summary>
      <div className="space-y-1 mt-2">
        {projects.map(project => <p key={project.id}><Link className={link} to={'/projectsDetail?id=' + project.id}>{project.name}</Link></p>)}
        {tasks.map(task => <p key={task.id}><Link className={link} to={'/taskDetails?id=' + task.id}>{task.title}</Link> · {words(task.status)} · {task.progress}%</p>)}
      </div>
    </details>}
  </article>;
}

function invitationStatus(invite) {
  if (invite.acceptedAt) return 'Accepted';
  if (invite.revokedAt) return 'Revoked';
  if (new Date(invite.expiresAt) <= new Date()) return 'Expired';
  if (invite.error) return 'Email failed';
  return invite.sentAt ? 'Email submitted for delivery' : 'Sending';
}

export function InvitationList({ resource, role, onChange }) {
  const api = useApi();
  const { busy, run } = useAction();
  const rows = resource.data?.filter(invite => invite.role === role);
  if (resource.error) return <LoadError error={resource.error} retry={resource.refresh} />;
  if (!rows) return <p className={muted}>Loading invitations…</p>;
  if (!rows.length) return <p className={card + ' ' + muted}>No invitations yet.</p>;
  return <div className={'surface table-scroll min-w-0'} tabIndex={0} role="region" aria-label="Invitation history">
    <table className="workspace-table invitation-table">
      <thead><tr><th scope="col">Email address</th><th scope="col">Status</th><th scope="col">Expires</th><th scope="col">Actions</th></tr></thead>
      <tbody>{rows.map(invite => {
        const open = !invite.acceptedAt && !invite.revokedAt;
        const status = invitationStatus(invite);
        const tone = { Accepted: 'APPROVED', 'Email failed': 'REVISION', Sending: 'PENDING', 'Email submitted for delivery': 'PENDING' }[status];
        return <tr key={invite.id}>
          <th scope="row" className="wrap-anywhere font-medium">{invite.email}</th>
          <td><span className="workflow-status" data-status={tone}>{status}</span>
            {open && invite.error && <p className="text-sm text-red-700 dark:text-red-400 mt-2 wrap-anywhere">{invite.error}</p>}</td>
          <td><time className={muted} dateTime={invite.expiresAt}>{dateTime(invite.expiresAt)}</time></td>
          <td>{open ? <div className="flex flex-wrap gap-2">
              <button className={secondary} disabled={busy} onClick={() => {
                if (!window.confirm('Send a new link and revoke the old invitation?')) return;
                void run(async () => {
                  const result = await api('/invitations', { method: 'POST', body: { email: invite.email, role, confirmed: true } });
                  onChange();
                  if (result.error) throw new Error(result.error);
                }, 'Invitation email accepted for delivery');
              }}>Reissue</button>
              <button className={secondary} disabled={busy} onClick={() => {
                if (!window.confirm('Revoke this unused invitation?')) return;
                void run(async () => {
                  await api('/invitations/' + invite.id + '/revoke', { method: 'PATCH', body: {} });
                  onChange();
                }, 'Invitation revoked');
              }}>Revoke</button>
          </div> : <span className={muted}>—</span>}</td>
        </tr>;
      })}</tbody>
    </table>
  </div>;
}

export default function People({ roleManagement = false }) {
  const { currentWorkspace } = useWorkspace();
  const invites = useResource('/invitations');
  const [activityVersion, setActivityVersion] = useState(0);
  const [query, setQuery] = useState('');
  const [inviting, setInviting] = useState(false);
  const refreshActivity = () => setActivityVersion(value => value + 1);
  const refresh = () => { invites.refresh(); refreshActivity(); };
  const accounts = currentWorkspace.members.map(member => member.user).filter(account =>
    (roleManagement || account.role === 'EMPLOYEE') &&
    [account.name, account.email, account.team, account.jobTitle].some(value => value.toLowerCase().includes(query.toLowerCase())));
  const groups = roleManagement ? [
    ['Admin accounts', accounts.filter(account => account.role === 'ADMIN')],
    ['Employees eligible for promotion', accounts.filter(account => account.role === 'EMPLOYEE' && account.active)],
  ] : [['Employee directory', accounts]];

  return <section className="space-y-6">
    <div className="flex flex-wrap justify-between gap-3">
      <Heading>{roleManagement ? 'Admin Management' : 'People Operations'}</Heading>
      <button className={button} onClick={() => setInviting(true)}>{roleManagement ? 'Invite Admin' : 'Invite Employee'}</button>
    </div>
    {inviting && <InviteMemberDialog isDialogOpen setIsDialogOpen={setInviting} role={roleManagement ? 'ADMIN' : 'EMPLOYEE'} refresh={refresh} />}
    <Field label="Search directory"><input className={input} value={query} onChange={e => setQuery(e.target.value)} placeholder="Name, email, team, or job title" /></Field>
    {groups.map(([label, list]) => <section key={label} className="space-y-3">
      <h2 className="font-semibold">{label}</h2>
      {list.length === 0 && <p className={muted}>No matching accounts.</p>}
      {list.map(account => <PersonCard key={account.id} account={account} roleManagement={roleManagement} refreshActivity={refreshActivity} />)}
    </section>)}
    <section className="space-y-3">
      <h2 className="font-semibold">Invitations and onboarding</h2>
      <InvitationList resource={invites} role={roleManagement ? 'ADMIN' : 'EMPLOYEE'} onChange={refresh} />
    </section>
    <section className="space-y-3">
      <h2 className="font-semibold">Account and role activity</h2>
      <ActivityList label="Account and role activity" key={activityVersion} resource="/activity?scope=accounts" />
    </section>
  </section>;
}
