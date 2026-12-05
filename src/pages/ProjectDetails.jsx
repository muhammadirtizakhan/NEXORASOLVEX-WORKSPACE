import { lazy, useEffect, useState } from "react";
import { useWorkspace } from "../app/api";
import { ProgressBar, muted } from "../app/ui";
import { Milestones } from "./Operations";
import { Announcements } from "./Announcements";
import ActivityList from "../components/ActivityList";
import { useResource } from "../app/api";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeftIcon, PlusIcon, SettingsIcon, BarChart3Icon, CalendarIcon, FileStackIcon, ZapIcon } from "lucide-react";
import ProjectSettings from "../components/ProjectSettings";
import CreateTaskDialog from "../components/CreateTaskDialog";
import ProjectCalendar from "../components/ProjectCalendar";
import ProjectTasks from "../components/ProjectTasks";

const ProjectAnalytics = lazy(() => import("../components/ProjectAnalytics"));

function ProjectReviewCount({ projectId }) {
    const resource = useResource('/review-count?projectId=' + encodeURIComponent(projectId));
    return <p className={muted}>{resource.error ? resource.error.message : 'Pending reviews · ' + (resource.data ?? 'Loading…')}</p>;
}

export default function ProjectDetail() {

    const [searchParams, setSearchParams] = useSearchParams();
    const id = searchParams.get('id');
    const activeTab = searchParams.get('tab') || 'tasks';
    const navigate = useNavigate();
    const { admin, currentWorkspace } = useWorkspace();
    const project = currentWorkspace.projects.find(project => project.id === id);
    const tasks = project?.tasks || [];
    const [showCreateTask, setShowCreateTask] = useState(false);
    const adminTab = ['settings', 'analytics', 'activity'].includes(activeTab);
    useEffect(() => { setShowCreateTask(false); }, [id]);

    const statusColors = {
        PLANNING: "bg-zinc-200 text-zinc-900 dark:bg-zinc-600 dark:text-zinc-200",
        ACTIVE: "bg-emerald-200 text-emerald-900 dark:bg-emerald-500 dark:text-emerald-900",
        ON_HOLD: "bg-amber-200 text-amber-900 dark:bg-amber-500 dark:text-amber-900",
        COMPLETED: "bg-blue-200 text-blue-900 dark:bg-blue-500 dark:text-blue-900",
        CANCELLED: "bg-red-200 text-red-900 dark:bg-red-500 dark:text-red-900",
    };

    if (!project) {
        return (
            <div className="p-6 text-center text-zinc-900 dark:text-zinc-200">
                <p className="text-3xl md:text-5xl mt-40 mb-10">Project not found</p>
                <button onClick={() => navigate('/projects')} className="mt-4 px-4 py-2 rounded bg-zinc-200 text-zinc-900 hover:bg-zinc-300 dark:bg-zinc-700 dark:text-white dark:hover:bg-zinc-600" >
                    Back to Projects
                </button>
            </div>
        );
    }

    return (
        <div className="space-y-5 text-zinc-900 dark:text-white">
            {/* Header */}
            <div className="flex max-md:flex-col gap-4 flex-wrap items-start justify-between">
                <div className="flex items-center gap-4">
                    <button className="p-1 rounded hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-600 dark:text-zinc-400" onClick={() => navigate('/projects')}>
                        <ArrowLeftIcon className="w-4 h-4" />
                    </button>
                    <div className="flex items-center gap-3">
                        <h1 className="text-xl font-medium">{project.name}</h1>
                        <span className={`px-2 py-1 rounded text-xs capitalize ${statusColors[project.status]}`} >
                            {project.archivedAt ? "Archived" : project.status.replace("_", " ")}
                        </span>
                    </div>
                </div>
                {admin && !project.archivedAt && <button onClick={() => setShowCreateTask(true)} className="flex items-center gap-2 px-5 py-2 text-sm rounded workspace-button" >
                    <PlusIcon className="size-4" />
                    New Task
                </button>}
            </div>

            {project.description && <p className={muted + " whitespace-pre-wrap"}>{project.description}</p>}
            <p className={muted}>{project.admin ? 'Project Admin: ' + project.admin.name + ' · ' : ''}{project.end_date ? 'Deadline: ' + project.end_date.slice(0, 10) : 'No project deadline'}</p>
            <ProgressBar value={project.progress} label={admin ? "Project progress" : "Assigned work progress"} />
            {/* Info Cards */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fit,minmax(9rem,1fr))]">
                {[
                    { label: "Total Tasks", value: tasks.length, color: "text-zinc-900 dark:text-white" },
                    { label: "Completed", value: tasks.filter((t) => t.status === "DONE").length, color: "text-emerald-700 dark:text-emerald-400" },
                    { label: "In Progress", value: tasks.filter((t) => t.status === "IN_PROGRESS").length, color: "text-amber-700 dark:text-amber-400" },
                    ...(admin ? [{ label: "Team Members", value: project.members.length, color: "text-blue-700 dark:text-blue-400" }] : []),
                ].map((card, idx) => (
                    <div key={idx} className="surface border border-zinc-200 dark:border-zinc-800 flex justify-between gap-2 p-4 py-2.5 rounded">
                        <div>
                            <div className="text-sm text-zinc-600 dark:text-zinc-400">{card.label}</div>
                            <div className={`text-2xl font-bold ${card.color}`}>{card.value}</div>
                        </div>
                        <ZapIcon className={`size-4 ${card.color}`} />
                    </div>
                ))}
            </div>

            {/* Tabs */}
            <div>
                <div className="surface flex flex-wrap max-sm:grid grid-cols-2 gap-1 p-1">
                    {[
                        { key: "tasks", label: "Tasks", icon: FileStackIcon },
                        { key: "calendar", label: "Calendar", icon: CalendarIcon },
                        { key: "milestones", label: "Milestones", icon: ZapIcon },
                        { key: "updates", label: "Updates", icon: FileStackIcon },
                        ...(admin ? [{ key: "activity", label: "Activity", icon: FileStackIcon },
                        { key: "analytics", label: "Analytics", icon: BarChart3Icon },
                        { key: "settings", label: "Settings", icon: SettingsIcon }] : []),
                    ].map((tabItem) => (
                        <button key={tabItem.key} onClick={() => { setSearchParams({ id: id, tab: tabItem.key }) }} aria-pressed={activeTab === tabItem.key} className={`project-tab flex items-center gap-2 px-3 sm:px-4 py-2 text-sm transition-colors ${activeTab === tabItem.key ? "bg-zinc-100 dark:bg-zinc-800/80" : "hover:bg-zinc-50 dark:hover:bg-zinc-700"}`} >
                            <tabItem.icon className="size-3.5" />
                            {tabItem.label}
                        </button>
                    ))}
                </div>

                <div className="mt-6">
                    {activeTab === "tasks" && (
                        <div className="min-w-0">
                            <ProjectTasks tasks={tasks} />
                        </div>
                    )}
                    {adminTab && !admin && <p role="alert">Admin access is required.</p>}
                    {activeTab === "milestones" && <Milestones project={project} />}
                    {activeTab === "updates" && <Announcements key={project.id} projectId={project.id} />}
                    {admin && activeTab === "activity" && <ActivityList label="Project activity" resource={"/activity?scope=project&projectId=" + project.id} />}
                    {admin && activeTab === "analytics" && (
                        <div className="min-w-0">
                            <ProjectReviewCount projectId={id} />
                            <ProjectAnalytics tasks={tasks} project={project} />
                        </div>
                    )}
                    {activeTab === "calendar" && (
                        <div className="min-w-0">
                            <ProjectCalendar key={project.id} project={project} tasks={tasks} />
                        </div>
                    )}
                    {admin && activeTab === "settings" && (
                        <div className="min-w-0">
                            <ProjectSettings key={project.id} project={project} />
                        </div>
                    )}
                </div>
            </div>

            {/* Create Task Modal */}
            {admin && showCreateTask && <CreateTaskDialog showCreateTask={showCreateTask} setShowCreateTask={setShowCreateTask} projectId={id} />}
        </div>
    );
}
