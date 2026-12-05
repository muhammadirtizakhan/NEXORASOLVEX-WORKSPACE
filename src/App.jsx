import { Announcements } from './pages/Announcements';
import { lazy, Suspense } from 'react';
import { Route, Routes, Link } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import Layout from './pages/Layout';
import Projects from './pages/Projects';
import { Settings, Profile } from './pages/Settings';
import { Notifications, SearchPage, SubmissionDetail, SubmissionsPage, TasksPage } from './pages/Operations';
import { Invitation, LoginPath } from './pages/Access';
import { AdminGate, WorkspaceGate } from './pages/WorkspaceGate';
import { link } from './app/ui';

const ProjectDetails = lazy(() => import('./pages/ProjectDetails'));
const TaskDetails = lazy(() => import('./pages/TaskDetails'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const People = lazy(() => import('./pages/People'));
const Reports = lazy(() => import('./pages/Reports'));
const Trash = lazy(() => import('./pages/Trash'));
const Attendance = lazy(() => import('./pages/Attendance'));

export default function App() {
  return <>
    <Toaster />
    <Suspense fallback={<p className="p-8" role="status">Loading view…</p>}>
    <Routes>
      <Route path="/login" element={<LoginPath admin />} />
      <Route path="/login/admin" element={<LoginPath admin />} />
      <Route path="/login/employee" element={<LoginPath />} />
      <Route path="/accept-invitation" element={<Invitation />} />
      <Route element={<WorkspaceGate />}>
        <Route element={<Layout />}>
          <Route index element={<Dashboard />} />
          <Route path="projects" element={<Projects />} />
          <Route path="projectsDetail" element={<ProjectDetails />} />
          <Route path="taskDetails" element={<TaskDetails />} />
          <Route path="tasks" element={<TasksPage />} />
          <Route path="submissions" element={<SubmissionsPage />} />
          <Route path="submission/:id" element={<SubmissionDetail />} />
          <Route path="announcements" element={<Announcements />} />
          <Route path="notifications" element={<Notifications />} />
          <Route path="attendance" element={<Attendance />} />
          <Route path="profile" element={<Profile />} />
          <Route path="search" element={<SearchPage />} />
          <Route element={<AdminGate />}>
            <Route path="team" element={<People />} />
            <Route path="admins" element={<People key="admins" roleManagement />} />
            <Route path="reports" element={<Reports />} />
            <Route path="trash" element={<Trash />} />
            <Route path="settings" element={<Settings />} />
          </Route>
          <Route path="*" element={<p>Page unavailable. <Link className={link} to="/">Return to dashboard</Link></p>} />
        </Route>
      </Route>
    </Routes>
    </Suspense>
  </>;
}
