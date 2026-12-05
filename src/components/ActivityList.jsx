import { useResource } from '../app/api';
import { dateTime, LoadError, muted, words } from '../app/ui';

const hiddenFields = new Set(['taskId', 'projectId', 'memberIds', 'adminId', 'assigneeId', 'announcementId', 'invitedBy']);

function formatDetail(key, value) {
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (key === 'progress' && typeof value === 'number') return value + '%';
  if (['status', 'role', 'from', 'to', 'decision'].includes(key) && typeof value === 'string') return words(value);
  return Array.isArray(value) ? value.join(', ') : String(value);
}

export default function ActivityList({ resource = '/activity', limit = 100, label = 'Recent workspace activity' }) {
  const activity = useResource(resource);
  if (activity.error) return <LoadError error={activity.error} retry={activity.refresh} />;
  if (!activity.data) return <p role="status" className={muted}>Loading activity…</p>;
  if (!activity.data.length) return <p className={muted}>No recorded activity yet.</p>;
  return <div className="surface table-scroll min-w-0" tabIndex={0} role="region" aria-label={label}>
    <table className="workspace-table activity-table">
      <caption className="sr-only">{label}</caption>
      <thead><tr><th scope="col">Activity</th><th scope="col">Performed by</th><th scope="col">Date &amp; time</th><th scope="col">Details</th></tr></thead>
      <tbody>{activity.data.slice(0, limit).map(item => {
        const details = Object.entries(item.details ?? {}).filter(([key, value]) =>
          !hiddenFields.has(key) && value != null && value !== '');
        return <tr key={item.id}>
          <th scope="row" className="font-medium wrap-anywhere">{item.action}</th>
          <td className="wrap-anywhere">{item.actor?.name || 'System'}</td>
          <td><time className={muted} dateTime={item.createdAt}>{dateTime(item.createdAt)}</time></td>
          <td>{details.length ? <dl className="activity-details">
            {details.map(([key, value]) => <div key={key}>
              <dt>{key.replace(/([a-z])([A-Z])/g, '$1 $2')}</dt>
              <dd>{formatDetail(key, value)}</dd>
            </div>)}
          </dl> : <span className={muted}>—</span>}</td>
        </tr>;
      })}</tbody>
    </table>
  </div>;
}
