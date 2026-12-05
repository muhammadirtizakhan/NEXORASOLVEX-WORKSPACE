import { lazy } from 'react';
import { Link } from 'react-router-dom';
import { useResource, useWorkspace } from '../app/api';
import { card, dateInput, Heading, link, LoadError, muted, overdue, ProgressBar, statuses, today, words } from '../app/ui';
import ActivityList from '../components/ActivityList';

const ProjectAnalytics = lazy(() => import('../components/ProjectAnalytics'));

export default function Reports() {
  const { currentWorkspace } = useWorkspace();
  const review = useResource('/review-count');
  const projects = currentWorkspace.projects.filter(project => !project.archivedAt);
  const tasks = projects.flatMap(project => project.tasks);
  const members = currentWorkspace.members.filter(member => member.user.active);
  return <section className="min-w-0 space-y-6">
    <Heading>Reports &amp; Analytics</Heading>
    <div className={card + ' grid gap-3 sm:grid-cols-3'}>
      <p>Blocked tasks <strong>{tasks.filter(task => task.blocker && task.status !== 'DONE').length}</strong></p>
      <p>Pending reviews <strong>{review.data ?? '…'}</strong></p>
      <p>Overdue projects <strong>{projects.filter(project => project.end_date && dateInput(project.end_date) < today() && !['COMPLETED', 'CANCELLED'].includes(project.status)).length}</strong></p>
      {review.error && <LoadError error={review.error} retry={review.refresh} />}
    </div>
    <ProjectAnalytics tasks={tasks} project={{ members }} />
    <section className="space-y-3">
      <h2 className="font-semibold">Project completion summaries</h2>
      {projects.map(project => <article className={card + ' space-y-2'} key={project.id}>
        <Link className={link + ' font-medium'} to={'/projectsDetail?id=' + project.id + '&tab=analytics'}>{project.name}</Link>
        <p className={muted}>{words(project.status)} · {project.tasks.filter(task => task.status === 'DONE').length}/{project.tasks.length} tasks done · {project.milestones.filter(item => item.completed).length}/{project.milestones.length} milestones complete</p>
        <ProgressBar value={project.progress} label="Project progress" />
      </article>)}
      {!projects.length && <p className={muted}>No current projects.</p>}
    </section>
    <section className={card}>
      <h2 className="font-semibold mb-3">Employee task allocation</h2>
      <div className="overflow-x-auto"><table className="w-full text-left text-sm">
        <thead><tr><th className="pr-4">Employee</th>{statuses.map(status => <th className="pr-4" key={status}>{words(status)}</th>)}<th>Overdue</th></tr></thead>
        <tbody>{members.filter(member => member.role === 'EMPLOYEE').map(({ user }) => {
          const assigned = tasks.filter(task => task.assigneeId === user.id);
          return <tr className="border-t border-zinc-200 dark:border-zinc-800" key={user.id}>
            <td className="py-2 pr-4">{user.name}</td>
            {statuses.map(status => <td key={status}>{assigned.filter(task => task.status === status).length}</td>)}
            <td>{assigned.filter(overdue).length}</td>
          </tr>;
        })}</tbody>
      </table></div>
      {!members.some(member => member.role === 'EMPLOYEE') && <p className={muted}>No active employees.</p>}
    </section>
    <section className="space-y-3"><h2 className="font-semibold">Recent workspace activity</h2><ActivityList /></section>
  </section>;
}
