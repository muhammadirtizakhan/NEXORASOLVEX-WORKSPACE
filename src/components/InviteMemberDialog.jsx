import { useApi, useAction } from "../app/api";
import toast from "react-hot-toast";
import { useState } from "react";
import { Mail, UserPlus } from "lucide-react";
import { useSelector } from "react-redux";

const InviteMemberDialog = ({ isDialogOpen, setIsDialogOpen, role = "EMPLOYEE", refresh }) => {

    const currentWorkspace = useSelector((state) => state.workspace?.currentWorkspace || null);
    const api = useApi();
    const { busy: isSubmitting, run } = useAction();
    const [formData, setFormData] = useState({ email: "" });
    const [confirmed, setConfirmed] = useState(false);
    const handleSubmit = e => {
        e.preventDefault();
        void run(async () => {
            const result = await api("/invitations", { method: "POST", body: { email: formData.email, role, confirmed } });
            refresh();
            setIsDialogOpen(false);
            if (result.error) toast.error(result.error);
            else toast.success("Invitation email accepted for delivery");
        });
    };

    if (!isDialogOpen) return null;

    return (
        <div className="workspace-modal fixed inset-0 p-4 bg-black/20 dark:bg-black/50 backdrop-blur flex items-center justify-center z-50">
            <div className="surface surface-dialog border border-zinc-300 dark:border-zinc-800 rounded-xl p-6 w-full max-w-md text-zinc-900 dark:text-zinc-200">
                {/* Header */}
                <div className="mb-4">
                    <h2 className="text-xl font-bold flex items-center gap-2">
                        <UserPlus className="size-5 text-zinc-900 dark:text-zinc-200" /> {role === "ADMIN" ? "Invite Admin" : "Invite Employee"}
                    </h2>
                    {currentWorkspace && (
                        <p className="text-sm text-zinc-700 dark:text-zinc-400">
                            Inviting to workspace: <span className="text-blue-600 dark:text-blue-400">{currentWorkspace.name}</span>
                        </p>
                    )}
                </div>

                {/* Form */}
                <form onSubmit={handleSubmit} className="space-y-4">
                    {/* Email */}
                    <div className="space-y-2">
                        <label htmlFor="email" className="text-sm font-medium text-zinc-900 dark:text-zinc-200">
                            Email Address
                        </label>
                        <div className="relative">
                            <Mail className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500 dark:text-zinc-400 w-4 h-4" />
                            <input type="email" value={formData.email} onChange={(e) => setFormData({ ...formData, email: e.target.value })} placeholder="Enter email address" className="pl-10 mt-1 w-full rounded border border-zinc-300 dark:border-zinc-700 dark:bg-zinc-900 text-zinc-900 dark:text-zinc-200 text-sm placeholder-zinc-400 dark:placeholder-zinc-500 py-2 focus:outline-none focus:border-blue-500" required />
                        </div>
                    </div>

                    {role === "ADMIN" && <label className="flex gap-2 items-start text-sm">
                        <input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} required />
                        Grant organization-wide access once the recipient verifies their email and accepts.
                    </label>}

                    <div className="flex justify-end gap-3 pt-2">
                        <button type="button" onClick={() => setIsDialogOpen(false)} className="px-5 py-2 rounded text-sm border border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition" >
                            Cancel
                        </button>
                        <button type="submit" disabled={isSubmitting || !currentWorkspace} className="px-5 py-2 rounded text-sm workspace-button disabled:opacity-50 hover:opacity-90 transition" >
                            {isSubmitting ? "Sending..." : "Send Invitation"}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
};

export default InviteMemberDialog;
