import { useAuth } from '@clerk/react';
import { useEffect, useState } from 'react';
import { useDispatch } from 'react-redux';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useWorkspace } from '../app/api';
import { clearWorkspace } from '../features/workspaceSlice';
import { AccessError } from './Access';

const retryDelays = [0, 400, 1000, 2000];

function ActiveWorkspace({ identity }) {
  const { reload } = useWorkspace();
  const dispatch = useDispatch();
  const location = useLocation();
  const [state, setState] = useState({ ready: false, error: null });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    async function openWorkspace() {
      for (const [index, delay] of retryDelays.entries()) {
        if (delay) await new Promise(resolve => setTimeout(resolve, delay));
        if (controller.signal.aborted) return;
        try {
          await reload(controller.signal);
          if (!controller.signal.aborted) setState({ ready: true, error: null });
          return;
        } catch (error) {
          if (controller.signal.aborted) return;
          const transient = [502, 503, 504].includes(error.status) || error instanceof TypeError;
          if (!transient || index === retryDelays.length - 1) {
            setState({ ready: false, error });
            return;
          }
        }
      }
    }
    void openWorkspace();
    return () => controller.abort();
  }, [reload, attempt, identity, location.pathname, location.search]);

  useEffect(() => () => { dispatch(clearWorkspace()); }, [dispatch]);

  if (state.error) return <AccessError error={state.error} retry={() => {
    setState({ ready: false, error: null });
    setAttempt(value => value + 1);
  }} />;
  if (!state.ready) return <p className="p-8" role="status">Loading workspace…</p>;
  return <Outlet />;
}

export function WorkspaceGate() {
  const { isLoaded, isSignedIn, userId } = useAuth();
  if (!isLoaded) return <p className="p-8" role="status">Loading sign-in…</p>;
  if (!isSignedIn) return <Navigate to="/login" replace />;
  return <ActiveWorkspace key={userId} identity={userId} />;
}

export function AdminGate() {
  const { admin } = useWorkspace();
  return admin ? <Outlet /> : <p role="alert">Admin access is required.</p>;
}
