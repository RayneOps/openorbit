"use client";

import { useEffect, useState } from "react";

import { useUser } from "@/components/UserProvider";
import { PageHeader, Spinner } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { formatDate } from "@/lib/format";

interface UserRow { id: string; email: string | null; full_name: string | null; role: "admin" | "member"; country: string | null; academic_level: string | null; created_at: string }

export default function UsersPage() {
  const { userId } = useUser();
  const [users, setUsers] = useState<UserRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = () => api<{ users: UserRow[] }>("/admin/users").then((r) => setUsers(r.users)).catch((e: ApiError) => setError(e.message));
  useEffect(() => { load(); }, []);

  const setRole = async (u: UserRow, role: "admin" | "member") => {
    if (!confirm(`Make ${u.email} ${role === "admin" ? "an admin" : "a member"}?`)) return;
    try { await api(`/admin/users/${u.id}`, { method: "PATCH", body: JSON.stringify({ role }) }); load(); }
    catch (e) { setError((e as ApiError).message); }
  };

  return (
    <>
      <PageHeader eyebrow="Admin" title="Users" description="New users sign up themselves; promote trusted people to admin here." />
      {error && <p className="mb-4 text-sm text-alert">{error}</p>}
      {!users ? <Spinner /> : (
        <div className="overflow-x-auto border-t border-ink">
          <table className="w-full min-w-[640px] text-sm">
            <thead><tr className="text-left">{["Name", "Email", "Country", "Level", "Joined", "Role", ""].map((h) => <th key={h} className="eyebrow border-b border-hair py-2 pr-4 font-medium">{h}</th>)}</tr></thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id} className="border-b border-hair">
                  <td className="py-2.5 pr-4 font-medium">{u.full_name ?? "—"}</td>
                  <td className="py-2.5 pr-4 text-xs">{u.email}</td>
                  <td className="py-2.5 pr-4 text-xs">{u.country ?? "—"}</td>
                  <td className="py-2.5 pr-4 text-xs">{u.academic_level ?? "—"}</td>
                  <td className="py-2.5 pr-4 text-xs">{formatDate(u.created_at)}</td>
                  <td className="py-2.5 pr-4"><span className={u.role === "admin" ? "chip-ink" : "chip"}>{u.role}</span></td>
                  <td className="py-2.5 text-right">
                    {u.id !== userId && (
                      <button className="btn-ghost btn-sm" onClick={() => setRole(u, u.role === "admin" ? "member" : "admin")}>
                        {u.role === "admin" ? "Make member" : "Make admin"}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
