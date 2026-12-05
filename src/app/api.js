import { useAuth } from '@clerk/react';
import { useCallback, useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import toast from 'react-hot-toast';
import { setWorkspace } from '../features/workspaceSlice';

export function useApi() {
  const { getToken } = useAuth();
  return useCallback(async (path, { method = 'GET', body, download = false, signal } = {}) => {
    const token = await getToken();
    if (!token) throw new Error('Your session has ended. Sign in again.');
    const headers = { Authorization: 'Bearer ' + token };
    const isForm = body instanceof FormData;
    if (body && !isForm) headers['Content-Type'] = 'application/json';
    const response = await fetch('/api' + path, {
      method, headers, body: isForm ? body : body ? JSON.stringify(body) : undefined, signal,
    });
    if (!response.ok) {
      const result = await response.json().catch(() => ({}));
      const error = new Error(result.error || 'The request failed (HTTP ' + response.status + ').');
      error.status = response.status;
      throw error;
    }
    if (!download) return response.json();
    if (!response.headers.get('content-type')?.startsWith('application/json')) return response.blob();
    const { downloadUrl } = await response.json();
    const file = await fetch(downloadUrl, { credentials: 'omit', signal, referrerPolicy: 'no-referrer' });
    if (!file.ok) throw new Error('This file could not be loaded. Try again later.');
    return file.blob();
  }, [getToken]);
}

export function useWorkspace() {
  const api = useApi();
  const dispatch = useDispatch();
  const state = useSelector(state => state.workspace);
  const reload = useCallback(async signal => {
    const data = await api('/workspace', { signal });
    if (!signal?.aborted) dispatch(setWorkspace(data));
    return data;
  }, [api, dispatch]);
  return { ...state, admin: state.user?.role === 'ADMIN', reload };
}

export function useResource(path, { pollMs } = {}) {
  const api = useApi();
  const [result, setResult] = useState(null);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    api(path, { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setResult({ path, data }); })
      .catch(error => { if (!controller.signal.aborted) setResult({ path, error }); });
    return () => controller.abort();
  }, [api, path, version]);
  const refresh = useCallback(() => setVersion(value => value + 1), []);
  useEffect(() => {
    if (!path || !pollMs) return;
    const timer = setInterval(() => { if (!document.hidden) refresh(); }, pollMs);
    return () => clearInterval(timer);
  }, [path, pollMs, refresh]);
  const current = result?.path === path ? result : null;
  return { data: current?.data, error: current?.error, refresh };
}

export function useAction() {
  const [busy, setBusy] = useState(false);
  async function run(action, success) {
    setBusy(true);
    try {
      const result = await action();
      if (success) toast.success(success);
      return result;
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  }
  return { busy, run };
}
