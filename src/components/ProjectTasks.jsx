import { DeleteAction } from "./DeleteAction";
import { format } from "date-fns";
import { useState, useMemo } from "react";
import { Link } from "react-router-dom";
import { useApi, useAction, useWorkspace } from "../app/api";
import { card, dateInput, Field, input, link, overdue, secondary } from "../app/ui";
import { Bug, CalendarIcon, GitCommit, MessageSquare, Square, Trash, XIcon, Zap } from "lucide-react";

const typeIcons = {
    BUG: { icon: Bug, color: "text-red-600 dark:text-red-400" },
    FEATURE: { icon: Zap, color: "text-blue-600 dark:text-blue-400" },
    TASK: { icon: Square, color: "text-green-600 dark:text-green-400" },
    IMPROVEMENT: { icon: GitCommit, color: "text-purple-600 dark:text-purple-400" },
    OTHER: { icon: MessageSquare, color: "text-amber-600 dark:text-amber-400" },
};

const priorityTexts = {
    LOW: { background: "bg-red-100 dark:bg-red-950", prioritycolor: "text-red-600 dark:text-red-400" },
    MEDIUM: { background: "bg-blue-100 dark:bg-blue-950", prioritycolor: "text-blue-600 dark:text-blue-400" },
    HIGH: { background: "bg-emerald-100 dark:bg-emerald-950", prioritycolor: "text-emerald-600 dark:text-emerald-400" },
};

const ProjectTasks = ({ tasks }) => {
    const api = useApi();
    const { admin, reload } = useWorkspace();
    const { busy, run } = useAction();
    const [selectedTasks, setSelectedTasks] = useState([]);

    const [filters, setFilters] = useState({
        status: "",
        type: "",
        priority: "",
        assignee: "",
    });

    const assigneeList = useMemo(
        () => Array.from(new Set(tasks.map((t) => t.assignee?.name).filter(Boolean))),
        [tasks]
    );

    const filteredTasks = useMemo(() => {
        return tasks.filter((task) => {
            const { status, type, priority, assignee } = filters;
            return (
                (!status || task.status === status) &&
                (!type || task.type === type) &&
                (!priority || task.priority === priority) &&
                (!assignee || task.assignee?.name === assignee)
            );
        });
    }, [filters, tasks]);

    const handleFilterChange = (e) => {
        const { name, value } = e.target;
        setFilters((prev) => ({ ...prev, [name]: value }));
    };

    const handleStatusChange = (task, status) => {
        void run(async () => {
            await api("/tasks/" + task.id + "/progress", { method: "PATCH", body: {
                status, progress: task.progress === 100 ? 0 : task.progress, blocker: task.blocker,
            } });
            await reload();
        }, "Task status saved");
    };

    const handleArchive = () => {
        if (!window.confirm("Archive the selected tasks? Their work history is preserved.")) return;
        void run(async () => {
            await api("/tasks/archive", { method: "PATCH", body: { ids: selectedTasks } });
            setSelectedTasks([]);
            await reload();
        }, "Tasks archived");
    };

    return (
        <div>
            {/* Filters */}
            <div className={card + " task-filter-bar mb-4"}>
                <div className="task-filter-fields">
                    {(admin ? ["status", "type", "priority", "assignee"] : ["status", "type", "priority"]).map((name) => {
                        const options = {
                            status: [
                                { label: "All Statuses", value: "" },
                                { label: "To Do", value: "TODO" },
                                { label: "In Progress", value: "IN_PROGRESS" },
                                { label: "Done", value: "DONE" },
                            ],
                            type: [
                                { label: "All Types", value: "" },
                                { label: "Task", value: "TASK" },
                                { label: "Bug", value: "BUG" },
                                { label: "Feature", value: "FEATURE" },
                                { label: "Improvement", value: "IMPROVEMENT" },
                                { label: "Other", value: "OTHER" },
                            ],
                            priority: [
                                { label: "All Priorities", value: "" },
                                { label: "Low", value: "LOW" },
                                { label: "Medium", value: "MEDIUM" },
                                { label: "High", value: "HIGH" },
                            ],
                            assignee: [
                                { label: "All Assignees", value: "" },
                                ...assigneeList.map((n) => ({ label: n, value: n })),
                            ],
                        };
                        const label = name[0].toUpperCase() + name.slice(1);
                        return (
                            <Field key={name} label={label}>
                                <select name={name} aria-label={label} value={filters[name]} onChange={handleFilterChange} className={input}>
                                    {options[name].map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
                                </select>
                            </Field>
                        );
                    })}

                </div>
                <div className="flex flex-wrap gap-2 empty:hidden">
                    {(filters.status || filters.type || filters.priority || filters.assignee) && (
                        <button type="button" onClick={() => setFilters({ status: "", type: "", priority: "", assignee: "" })} className={secondary} >
                            <XIcon className="size-3" /> Reset
                        </button>
                    )}

                    {admin && selectedTasks.length > 0 && (
                        <button type="button" onClick={handleArchive} disabled={busy} className={secondary} >
                            <Trash className="size-3" /> Archive
                        </button>
                    )}
                </div>
            </div>

            {/* Tasks Table */}
            <div className="surface overflow-auto rounded-lg lg:border border-zinc-300 dark:border-zinc-800">
                <div className="w-full">
                    {/* Desktop/Table View */}
                    <div className="hidden lg:block overflow-x-auto">
                        <table className="min-w-full text-sm text-left text-zinc-900 dark:text-zinc-300">
                            <thead className="text-xs uppercase dark:bg-zinc-800/70 text-zinc-500 dark:text-zinc-400 ">
                                <tr>
                                    {admin && <th className="pl-2 pr-1">
                                        <input aria-label="Select all visible tasks" onChange={e => setSelectedTasks(e.target.checked ? filteredTasks.map(task => task.id) : [])} checked={filteredTasks.length > 0 && filteredTasks.every(task => selectedTasks.includes(task.id))} type="checkbox" className="size-3 accent-zinc-600 dark:accent-zinc-500" />
                                    </th>}
                                    <th className="px-4 py-3">Title</th>
                                    <th className="px-4 py-3">Type</th>
                                    <th className="px-4 py-3">Priority</th>
                                    <th className="px-4 py-3">Status</th>
                                    <th className="px-4 py-3">Assignee</th>
                                    <th className="px-4 py-3">Due Date</th>
                                    {admin && <th className="px-4 py-3">Actions</th>}
                                </tr>
                            </thead>
                            <tbody>
                                {filteredTasks.length > 0 ? (
                                    filteredTasks.map((task) => {
                                        const { icon: Icon, color } = typeIcons[task.type] || {};
                                        const { background, prioritycolor } = priorityTexts[task.priority] || {};

                                        return (
                                            <tr key={task.id} className=" border-t border-zinc-300 dark:border-zinc-800 group hover:bg-zinc-50 dark:hover:bg-zinc-700 transition-all" >
                                                {admin && <td className="pl-2 pr-1">
                                                    <input aria-label={"Select " + task.title} type="checkbox" className="size-3 accent-zinc-600 dark:accent-zinc-500" onChange={() => selectedTasks.includes(task.id) ? setSelectedTasks(selectedTasks.filter((i) => i !== task.id)) : setSelectedTasks((prev) => [...prev, task.id])} checked={selectedTasks.includes(task.id)} />
                                                </td>}
                                                <td className="px-4 py-2"><Link className={link} to={"/taskDetails?id=" + task.id}>{task.title}</Link>
                                                    {task.blocker && <p className="text-xs text-amber-700 dark:text-amber-300">Blocked</p>}</td>
                                                <td className="px-4 py-2">
                                                    <div className="flex items-center gap-2">
                                                        {Icon && <Icon className={`size-4 ${color}`} />}
                                                        <span className={`uppercase text-xs ${color}`}>{task.type}</span>
                                                    </div>
                                                </td>
                                                <td className="px-4 py-2">
                                                    <span className={`text-xs px-2 py-1 rounded ${background} ${prioritycolor}`}>
                                                        {task.priority}
                                                    </span>
                                                </td>
                                                <td onClick={e => e.stopPropagation()} className="px-4 py-2">
                                                    <select aria-label={"Status of " + task.title} disabled={busy || task.readOnly} name="status" onChange={(e) => handleStatusChange(task, e.target.value)} value={task.status} className="group-hover:ring ring-zinc-100 outline-none px-2 pr-4 py-1 rounded text-sm text-zinc-900 dark:text-zinc-200 cursor-pointer" >
                                                        <option value="TODO">To Do</option>
                                                        <option value="IN_PROGRESS">In Progress</option>
                                                        <option value="DONE">Done</option>
                                                    </select><span className="ml-2 text-xs">{task.progress}%</span>
                                                </td>
                                                <td className="px-4 py-2">
                                                    <div className="flex items-center gap-2">
                                                        {task.assignee?.name || "-"}
                                                    </div>
                                                </td>
                                                <td className="px-4 py-2">
                                                    <div className="flex items-center gap-1 text-zinc-600 dark:text-zinc-400">
                                                        <CalendarIcon className="size-4" />
                                                        {task.due_date ? format(new Date(dateInput(task.due_date) + "T12:00:00"), "dd MMMM") : "No deadline"}{overdue(task) && <span className="text-red-600 dark:text-red-400">Overdue</span>}
                                                    </div>
                                                </td>
                                                {admin && <td className="px-4 py-2"><DeleteAction path={"/tasks/" + task.id} label="Delete task" impact
                                                        message={'Move "' + task.title + '" and its work to Trash?'} onDone={async () => { setSelectedTasks(ids => ids.filter(id => id !== task.id)); await reload(); }} /></td>}
                                            </tr>
                                        );
                                    })
                                ) : (
                                    <tr>
                                        <td colSpan={admin ? 8 : 6} className="text-center text-zinc-500 dark:text-zinc-400 py-6">
                                            No tasks found for the selected filters.
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>

                    {/* Mobile/Card View */}
                    <div className="lg:hidden flex flex-col gap-4">
                        {filteredTasks.length > 0 ? (
                            filteredTasks.map((task) => {
                                const { icon: Icon, color } = typeIcons[task.type] || {};
                                const { background, prioritycolor } = priorityTexts[task.priority] || {};

                                return (
                                    <div key={task.id} className="surface  border border-zinc-300 dark:border-zinc-800 rounded-lg p-4 flex flex-col gap-2">
                                        <div className="flex items-center justify-between">
                                            <Link className={link + " text-sm font-semibold"} to={"/taskDetails?id=" + task.id}>{task.title}</Link>
                                            {admin && <input aria-label={"Select " + task.title} type="checkbox" className="size-4 accent-zinc-600 dark:accent-zinc-500" onChange={() => selectedTasks.includes(task.id) ? setSelectedTasks(selectedTasks.filter((i) => i !== task.id)) : setSelectedTasks((prev) => [...prev, task.id])} checked={selectedTasks.includes(task.id)} />}
                                        </div>

                                        <div className="text-xs text-zinc-600 dark:text-zinc-400 flex items-center gap-2">
                                            {Icon && <Icon className={`size-4 ${color}`} />}
                                            <span className={`${color} uppercase`}>{task.type}</span>
                                        </div>

                                        <div>
                                            <span className={`text-xs px-2 py-1 rounded ${background} ${prioritycolor}`}>
                                                {task.priority}
                                            </span>
                                        </div>

                                        <div>
                                            <label className="text-zinc-600 dark:text-zinc-400 text-xs">Status</label>
                                            <select aria-label={"Status of " + task.title} disabled={busy || task.readOnly} name="status" onChange={(e) => handleStatusChange(task, e.target.value)} value={task.status} className="w-full mt-1 bg-zinc-100 dark:bg-zinc-800 ring-1 ring-zinc-300 dark:ring-zinc-700 outline-none px-2 py-1 rounded text-sm text-zinc-900 dark:text-zinc-200" >
                                                <option value="TODO">To Do</option>
                                                <option value="IN_PROGRESS">In Progress</option>
                                                <option value="DONE">Done</option>
                                            </select><span className="text-xs">{task.progress}% complete</span>
                                        </div>

                                        <div className="flex items-center gap-2 text-sm text-zinc-700 dark:text-zinc-300">
                                            {task.assignee?.name || "-"}
                                        </div>

                                        <div className="flex items-center gap-2 text-sm text-zinc-600 dark:text-zinc-400">
                                            <CalendarIcon className="size-4" />
                                            {task.due_date ? format(new Date(dateInput(task.due_date) + "T12:00:00"), "dd MMMM") : "No deadline"}{overdue(task) && <span className="text-red-600 dark:text-red-400">Overdue</span>}
                                        </div>
                                        {admin && <div><DeleteAction path={"/tasks/" + task.id} label="Delete task" impact
                                                        message={'Move "' + task.title + '" and its work to Trash?'} onDone={async () => { setSelectedTasks(ids => ids.filter(id => id !== task.id)); await reload(); }} /></div>}
                                    </div>
                                );
                            })
                        ) : (
                            <p className="text-center text-zinc-500 dark:text-zinc-400 py-4">
                                No tasks found for the selected filters.
                            </p>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
};

export default ProjectTasks;
