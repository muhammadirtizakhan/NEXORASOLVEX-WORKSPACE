import { useNavigate } from "react-router-dom";
import { DeleteAction } from "./DeleteAction";
import { useApi, useAction, useWorkspace } from "../app/api";
import { dateInput } from "../app/ui";
import { Plus, Save } from "lucide-react";
import { useState } from "react";
import AddProjectMember from "./AddProjectMember";

export default function ProjectSettings({ project }) {

    const navigate = useNavigate();
    const api = useApi();
    const { currentWorkspace, reload } = useWorkspace();
    const [formData, setFormData] = useState(() => ({
        name: project.name, description: project.description, status: project.status, priority: project.priority,
        start_date: dateInput(project.start_date), end_date: dateInput(project.end_date), adminId: project.adminId || "",
    }));
    const [isDialogOpen, setIsDialogOpen] = useState(false);
    const { busy: isSubmitting, run } = useAction();

    const handleSubmit = e => {
        e.preventDefault();
        void run(async () => {
            await api("/projects/" + project.id, { method: "PATCH", body: formData });
            await reload();
        }, "Project saved");
    };

    const setArchived = () => {
        if (!window.confirm(project.archivedAt ? "Restore this project?" : "Archive this project? Employee access to its tasks will end. Submission history is preserved.")) return;
        void run(async () => {
            await api("/projects/" + project.id + "/archive", { method: "PATCH", body: { archived: !project.archivedAt } });
            await reload();
        }, project.archivedAt ? "Project restored" : "Project archived");
    };

    const inputClasses = "w-full px-3 py-2 rounded mt-2 border text-sm dark:bg-zinc-900 border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-zinc-300";

    const cardClasses = "surface rounded-lg border p-6 border-zinc-300 dark:border-zinc-800";

    const labelClasses = "text-sm text-zinc-600 dark:text-zinc-400";

    return (
        <div className="grid lg:grid-cols-2 gap-8">
            {/* Project Details */}
            <div className={cardClasses}>
                <h2 className="text-lg font-medium text-zinc-900 dark:text-zinc-300 mb-4">Project Details</h2>
                <form onSubmit={handleSubmit} className="space-y-4">
                    {/* Name */}
                    <div className="space-y-2">
                        <label className={labelClasses}>Project Name</label>
                        <input value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })} className={inputClasses} required />
                    </div>

                    {/* Description */}
                    <div className="space-y-2">
                        <label className={labelClasses}>Description</label>
                        <textarea value={formData.description} onChange={(e) => setFormData({ ...formData, description: e.target.value })} className={inputClasses + " h-24"} />
                    </div>

                    {/* Status & Priority */}
                    <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-2">
                            <label className={labelClasses}>Status</label>
                            <select value={formData.status} onChange={(e) => setFormData({ ...formData, status: e.target.value })} className={inputClasses} >
                                <option value="PLANNING">Planning</option>
                                <option value="ACTIVE">Active</option>
                                <option value="ON_HOLD">On Hold</option>
                                <option value="COMPLETED">Completed</option>
                                <option value="CANCELLED">Cancelled</option>
                            </select>
                        </div>

                        <div className="space-y-2">
                            <label className={labelClasses}>Priority</label>
                            <select value={formData.priority} onChange={(e) => setFormData({ ...formData, priority: e.target.value })} className={inputClasses} >
                                <option value="LOW">Low</option>
                                <option value="MEDIUM">Medium</option>
                                <option value="HIGH">High</option>
                            </select>
                        </div>
                    </div>

                    {/* Timeline */}
                    <div className="space-y-4 grid grid-cols-2 gap-4">
                        <div className="space-y-2">
                            <label className={labelClasses}>Start Date</label>
                            <input type="date" value={formData.start_date} onChange={(e) => setFormData({ ...formData, start_date: e.target.value })} className={inputClasses} />
                        </div>
                        <div className="space-y-2">
                            <label className={labelClasses}>End Date</label>
                            <input type="date" value={formData.end_date} onChange={(e) => setFormData({ ...formData, end_date: e.target.value })} className={inputClasses} />
                        </div>
                    </div>

                    <label className={labelClasses}>Project Admin
                        <select className={inputClasses} value={formData.adminId} onChange={e => setFormData({ ...formData, adminId: e.target.value })}>
                            <option value="">Unassigned</option>
                            {currentWorkspace.members.filter(member => member.role === "ADMIN" && member.user.active).map(member =>
                                <option key={member.id} value={member.id}>{member.user.name}</option>)}
                        </select>
                    </label>
                    {/* Save Button */}
                    <button type="submit" disabled={isSubmitting} className="ml-auto flex items-center text-sm justify-center gap-2 workspace-button px-4 py-2 rounded" >
                        <Save className="size-4" /> {isSubmitting ? "Saving..." : "Save Changes"}
                    </button>
                </form>
                <div className="mt-4 flex flex-wrap gap-3 items-center">
                    <button type="button" disabled={isSubmitting} className="text-sm underline" onClick={setArchived}>{project.archivedAt ? "Restore project" : "Archive project"}</button>
                    <DeleteAction path={"/projects/" + project.id} label="Delete project" impact
                        message={'Move "' + project.name + '" and its work to Trash?'}
                        onDone={async () => { await reload(); navigate("/trash"); }} />
                </div>
            </div>

            {/* Team Members */}
            <div className="space-y-6">
                <div className={cardClasses}>
                    <div className="flex items-center justify-between gap-4">
                        <h2 className="text-lg font-medium text-zinc-900 dark:text-zinc-300 mb-4">
                            Team Members <span className="text-sm text-zinc-600 dark:text-zinc-400">({project.members.length})</span>
                        </h2>
                        <button aria-label="Add member" disabled={Boolean(project.archivedAt)} type="button" onClick={() => setIsDialogOpen(true)} className="p-2 rounded-lg border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800" >
                            <Plus className="size-4 text-zinc-900 dark:text-zinc-300" />
                        </button>
                        {isDialogOpen && <AddProjectMember isDialogOpen setIsDialogOpen={setIsDialogOpen} />}
                    </div>

                    {/* Member List */}
                    {project.members.length > 0 && (
                        <div className="space-y-2 mt-2 max-h-32 overflow-y-auto">
                            {project.members.map((member, index) => (
                                <div key={index} className="flex flex-wrap gap-2 items-center justify-between px-3 py-2 rounded dark:bg-zinc-800 text-sm text-zinc-900 dark:text-zinc-300" >
                                    <span> {member?.user?.email || "Unknown"} </span>
                                    <button type="button" className="underline" disabled={isSubmitting} onClick={() => {
                                        if (!window.confirm("Remove this member and unassign their tasks? Submissions and activity will be preserved.")) return;
                                        void run(async () => {
                                            await api("/projects/" + project.id + "/members/" + member.user.id, { method: "PUT", body: { add: false } });
                                            await reload();
                                        }, "Project member removed");
                                    }}>Remove</button>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
