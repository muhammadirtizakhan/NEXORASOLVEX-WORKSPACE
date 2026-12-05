import { Trash2 } from 'lucide-react';
import { useAction, useApi } from '../app/api';
import { secondary } from '../app/ui';

export function DeleteAction({ path, label, message, onDone, method = 'DELETE', impact = false }) {
  const api = useApi();
  const { busy, run } = useAction();
  const handleClick = () => void run(async () => {
    const counts = impact ? await api(path + '/delete-impact') : null;
    const summary = counts ? '\n\nRelated records: ' + Object.entries(counts).map(([type, count]) => count + ' ' + type).join(', ') + '.' : '';
    if (!window.confirm(message + summary)) return;
    await api(path, { method });
    await onDone();
  });
  return <button type="button" className={secondary + ' danger-action'} disabled={busy} onClick={handleClick}>
    <Trash2 size={15} aria-hidden="true" />{busy ? 'Working…' : label}
  </button>;
}
