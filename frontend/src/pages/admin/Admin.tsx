import { useCallback, useEffect, useMemo, useState } from "react"
import { Settings, Users, Shield, Database, Key, RefreshCw, Save, Lock } from "lucide-react"
import { useToast } from "../../components/projects/Toast"
import { useAuth } from "../../context/AuthContext"
import {
  ADMIN_ROLES, getManagedUsers, updateManagedUserRole, getRolePermissions,
  saveRolePermissions, getUserPermissionOverrides, saveUserPermissionOverrides,
  type AdminRole, type ManagedUser, type PermissionModule, type PermissionAction, type PermissionItem,
} from "../../services/adminApi"

const MODULES: { key: PermissionModule; label: string }[] = [
  { key: "dashboard", label: "Dashboard" }, { key: "projects", label: "Project Management" },
  { key: "events", label: "Event Management" }, { key: "beneficiaries", label: "Beneficiaries" },
  { key: "people_management", label: "People Management / HR" }, { key: "resources", label: "Resources & Budget" },
  { key: "reports", label: "Reports" }, { key: "communication", label: "Communication" },
  { key: "occasions", label: "Occasions" }, { key: "engagement", label: "Engagement" },
  { key: "outcomes", label: "Outcomes" }, { key: "birthday_project", label: "Birthday Project" },
  { key: "donor_management", label: "Donor Management" }, { key: "admin", label: "Admin & Settings" },
]
const ACTIONS: PermissionAction[] = ["view", "create", "edit", "delete", "approve"]
const keyOf = (module: PermissionModule, action: PermissionAction) => `${module}:${action}`
const toMap = (items: PermissionItem[]) => Object.fromEntries(items.map(p => [keyOf(p.module, p.action), p.allowed])) as Record<string, boolean>
const toItems = (map: Record<string, boolean>): PermissionItem[] => MODULES.flatMap(({ key }) => ACTIONS.map(action => ({ module: key, action, allowed: Boolean(map[keyOf(key, action)]) })))
const roleDescriptions: Record<AdminRole, string> = {
  Admin: "Full system access. Protected from permission restrictions.",
  "Project Manager": "Manages assigned projects, proposals, plans and activities.",
  HR: "Manages employee and intern records, attendance, leave, recruitment and payroll workflows.",
  Staff: "Accesses operational records and performs permitted updates.",
  Employee: "Accesses personal work details and assigned tasks.",
  Intern: "Accesses internship details, mentor feedback, assigned tasks and attendance.",
  Volunteer: "Accesses volunteer-facing workflows.", Board: "Accesses board-facing information and workflows.",
  Member: "Access is granted only when explicitly configured.",
}
const auditLogs = [
  { user: "Rahul Mehta", action: "Exported donor database", module: "Donors", time: "7 Oct, 11:32 AM", risk: "Medium" },
  { user: "Priya Sharma", action: "Approved project proposal PP-2025-010", module: "Projects", time: "7 Oct, 10:15 AM", risk: "Low" },
  { user: "Admin", action: "Created new user: Deepika Rao", module: "Admin", time: "5 Oct, 3:20 PM", risk: "Low" },
  { user: "Amit Kumar", action: "Deleted budget entry BUD-2025-042", module: "Resources", time: "4 Oct, 2:45 PM", risk: "High" },
]
const riskStyle: Record<string, string> = { Low: "badge badge-green", Medium: "badge badge-yellow", High: "badge badge-red" }
const systemSettings = [
  { category: "Donor Categories", description: "Individual, Corporate, Organisation, Partner, Advisor" },
  { category: "Contribution Types", description: "Cash, Cheque, NEFT, UPI, Material, Time" },
  { category: "Campaign Settings", description: "Campaign duration, goal tracking, matching rules" },
  { category: "Notification Settings", description: "Email alerts, WhatsApp, in-app notifications" },
  { category: "Communication Settings", description: "Email templates, reply-to, SMTP config" },
  { category: "User Permissions", description: "Configure role permissions and individual user exceptions" },
  { category: "Data / Export Settings", description: "Data retention, export formats, backup schedule" },
]

export default function AdminPage() {
  const [activeTab, setActiveTab] = useState("users")
  const [users, setUsers] = useState<ManagedUser[]>([])
  const [draftRoles, setDraftRoles] = useState<Record<string, AdminRole>>({})
  const [usersLoading, setUsersLoading] = useState(true)
  const [savingUserId, setSavingUserId] = useState<string | null>(null)
  const [usersError, setUsersError] = useState("")
  const [selectedRole, setSelectedRole] = useState<AdminRole>("Project Manager")
  const [rolePermissions, setRolePermissions] = useState<Record<string, boolean>>({})
  const [roleLoading, setRoleLoading] = useState(false)
  const [roleSaving, setRoleSaving] = useState(false)
  const [selectedUserId, setSelectedUserId] = useState("")
  const [userOverrides, setUserOverrides] = useState<Record<string, boolean>>({})
  const [userPermissionLoading, setUserPermissionLoading] = useState(false)
  const [userPermissionSaving, setUserPermissionSaving] = useState(false)
  const { user: signedInUser } = useAuth()
  const toast = useToast()

  const loadUsers = useCallback(async () => {
    setUsersLoading(true); setUsersError("")
    try {
      const result = await getManagedUsers()
      setUsers(result)
      setDraftRoles(Object.fromEntries(result.map(user => [user.id, user.role])))
      setSelectedUserId(current => current || result.find(user => user.role !== "Admin")?.id || "")
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unable to load user accounts."
      setUsersError(message); toast.error(message)
    } finally { setUsersLoading(false) }
  }, [toast])
  useEffect(() => { void loadUsers() }, [loadUsers])

  const loadRoleMatrix = useCallback(async (role: AdminRole) => {
    setRoleLoading(true)
    try { const result = await getRolePermissions(role); setRolePermissions(toMap(result.permissions)) }
    catch (error) { toast.error(error instanceof Error ? error.message : "Unable to load role permissions."); setRolePermissions({}) }
    finally { setRoleLoading(false) }
  }, [toast])
  const loadUserMatrix = useCallback(async (id: string) => {
    if (!id) { setUserOverrides({}); return }
    setUserPermissionLoading(true)
    try { const result = await getUserPermissionOverrides(id); setUserOverrides(toMap(result.overrides)) }
    catch (error) { toast.error(error instanceof Error ? error.message : "Unable to load user permissions."); setUserOverrides({}) }
    finally { setUserPermissionLoading(false) }
  }, [toast])
  useEffect(() => { if (activeTab === "permissions") void loadRoleMatrix(selectedRole) }, [activeTab, selectedRole, loadRoleMatrix])
  useEffect(() => { if (activeTab === "permissions") void loadUserMatrix(selectedUserId) }, [activeTab, selectedUserId, loadUserMatrix])

  const saveRole = async (account: ManagedUser) => {
    const role = draftRoles[account.id]
    if (!role || role === account.role) return
    setSavingUserId(account.id)
    try {
      const updated = await updateManagedUserRole(account.id, role)
      setUsers(current => current.map(user => user.id === account.id ? updated : user))
      setDraftRoles(current => ({ ...current, [account.id]: updated.role }))
      toast.success(`${account.fullName}'s role is now ${updated.role}.`)
    } catch (error) { toast.error(error instanceof Error ? error.message : "Unable to update this user’s role.") }
    finally { setSavingUserId(null) }
  }
  const saveRoleMatrix = async () => {
    setRoleSaving(true)
    try { await saveRolePermissions(selectedRole, toItems(rolePermissions)); toast.success(`Permissions saved for ${selectedRole}.`) }
    catch (error) { toast.error(error instanceof Error ? error.message : "Unable to save role permissions.") }
    finally { setRoleSaving(false) }
  }
  const saveUserMatrix = async () => {
    if (!selectedUserId) return
    setUserPermissionSaving(true)
    try {
      const overrides = MODULES.flatMap(({ key }) => ACTIONS.filter(action => Object.prototype.hasOwnProperty.call(userOverrides, keyOf(key, action))).map(action => ({ module: key, action, allowed: userOverrides[keyOf(key, action)] })))
      await saveUserPermissionOverrides(selectedUserId, overrides)
      toast.success("Individual user exceptions saved.")
    } catch (error) { toast.error(error instanceof Error ? error.message : "Unable to save individual permissions.") }
    finally { setUserPermissionSaving(false) }
  }
  const selectedUser = useMemo(() => users.find(user => user.id === selectedUserId), [users, selectedUserId])
  const setUserOverride = (module: PermissionModule, action: PermissionAction, value: string) => {
    const key = keyOf(module, action)
    setUserOverrides(current => {
      const next = { ...current }
      if (value === "inherit") delete next[key]
      else next[key] = value === "allow"
      return next
    })
  }

  return <div className="flex flex-col gap-5">
    <div className="flex items-center justify-between gap-3"><div><h1 className="page-title">Admin & Settings</h1><p className="page-subtitle">User management, access control, audit logs, and system configuration</p></div><button type="button" className="btn-secondary" onClick={() => void loadUsers()} disabled={usersLoading || savingUserId !== null}><RefreshCw size={15} className={usersLoading ? "animate-spin" : ""} /> Refresh users</button></div>
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">{[
      { label: "Total Users", value: usersLoading ? "…" : String(users.length), icon: <Users size={18} />, color: "#1AACB8" },
      { label: "Available Roles", value: String(ADMIN_ROLES.length), icon: <Shield size={18} />, color: "#6366F1" },
      { label: "Permission Modules", value: String(MODULES.length), icon: <Database size={18} />, color: "#F59E0B" },
      { label: "Access Controls", value: String(MODULES.length * ACTIONS.length), icon: <Key size={18} />, color: "#EF4444" },
    ].map(stat => <div key={stat.label} className="stat-card flex items-center gap-3"><div className="p-2.5 rounded-xl" style={{ background: stat.color + "15" }}><span style={{ color: stat.color }}>{stat.icon}</span></div><div><div className="text-xl font-extrabold text-slate-800">{stat.value}</div><div className="text-xs text-slate-500">{stat.label}</div></div></div>)}</div>
    <div className="tab-bar w-fit flex-wrap">{["users", "roles", "permissions", "audit", "settings"].map(tab => <button key={tab} className={`tab-item capitalize ${activeTab === tab ? "active" : ""}`} onClick={() => setActiveTab(tab)}>{tab}</button>)}</div>

    {activeTab === "users" && <div className="card overflow-hidden"><div className="card-header"><div><span className="card-title">Office account access</span><p className="mt-1 text-xs text-slate-500">Select a role and save the change to update an account’s access.</p></div><span className="text-xs text-slate-400">{users.length} accounts</span></div>
      {usersError ? <div className="m-5 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800"><p>{usersError}</p><button type="button" className="mt-2 font-semibold underline" onClick={() => void loadUsers()}>Try again</button></div> : usersLoading ? <div className="p-10 text-center text-sm text-slate-500"><RefreshCw size={16} className="inline animate-spin" /> Loading office accounts…</div> : users.length === 0 ? <p className="p-8 text-center text-sm text-slate-500">No registered accounts yet.</p> : <div className="overflow-x-auto"><table className="data-table w-full"><thead><tr><th>Office user</th><th>Current role</th><th>Change role</th><th>Action</th></tr></thead><tbody>{users.map(account => { const self = account.id === signedInUser?.id; const changed = draftRoles[account.id] !== account.role; return <tr key={account.id}><td><div className="font-semibold text-slate-800">{account.fullName}</div><div className="text-xs text-slate-500">{account.email}</div></td><td><span className="badge badge-teal">{account.role}</span></td><td><select className="form-input min-w-40" value={draftRoles[account.id] ?? account.role} disabled={self || savingUserId !== null} onChange={event => { const role = ADMIN_ROLES.find(option => option === event.target.value); if (role) setDraftRoles(current => ({ ...current, [account.id]: role })) }}>{ADMIN_ROLES.map(role => <option key={role} value={role}>{role}</option>)}</select>{self && <p className="mt-1 text-xs text-slate-400">Ask another admin to change your role.</p>}</td><td><button type="button" className="btn-primary min-w-24 justify-center py-1.5 text-xs" disabled={!changed || self || savingUserId !== null} onClick={() => void saveRole(account)}>{savingUserId === account.id ? "Saving…" : "Save role"}</button></td></tr> })}</tbody></table></div>}
    </div>}

    {activeTab === "roles" && <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">{ADMIN_ROLES.map(role => <div key={role} className="card"><div className="card-body flex flex-col gap-3"><div className="flex items-center justify-between"><div className="flex items-center gap-2"><Shield size={16} style={{ color: "#1AACB8" }} /><span className="font-bold text-slate-800">{role}</span></div><span className="badge badge-teal">{users.filter(user => user.role === role).length} users</span></div><p className="text-xs leading-5 text-slate-600">{roleDescriptions[role]}</p><button type="button" className="btn-secondary text-xs" onClick={() => { setSelectedRole(role); setActiveTab("permissions") }}>Configure permissions</button></div></div>)}</div>}

    {activeTab === "permissions" && <div className="flex flex-col gap-5">
      <div className="card"><div className="card-body flex flex-col gap-3"><div><h2 className="card-title">Role permission matrix</h2><p className="mt-1 text-xs text-slate-500">Choose what users with the selected role can view, create, edit, delete or approve.</p></div><div className="flex flex-wrap items-center gap-3"><label className="text-sm font-semibold">Select role</label><select className="form-input max-w-xs" value={selectedRole} onChange={event => setSelectedRole(event.target.value as AdminRole)}>{ADMIN_ROLES.map(role => <option key={role} value={role}>{role}</option>)}</select>{selectedRole === "Admin" && <span className="text-xs text-amber-700">Admin access is protected.</span>}</div></div>
        {roleLoading ? <p className="p-8 text-center text-sm text-slate-500">Loading permissions…</p> : <div className="overflow-x-auto"><table className="data-table w-full"><thead><tr><th>Module</th>{ACTIONS.map(action => <th key={action} className="text-center capitalize">{action}</th>)}</tr></thead><tbody>{MODULES.map(({ key, label }) => <tr key={key}><td className="font-semibold text-slate-700">{label}</td>{ACTIONS.map(action => <td key={action} className="text-center"><input type="checkbox" aria-label={`${label} ${action}`} className="h-4 w-4 accent-teal-600" checked={Boolean(rolePermissions[keyOf(key, action)])} disabled={selectedRole === "Admin" || roleSaving} onChange={event => setRolePermissions(current => ({ ...current, [keyOf(key, action)]: event.target.checked }))} /></td>)}</tr>)}</tbody></table></div>}
        <div className="card-body flex justify-end border-t border-slate-100"><button type="button" className="btn-primary" disabled={selectedRole === "Admin" || roleLoading || roleSaving} onClick={() => void saveRoleMatrix()}><Save size={15} /> {roleSaving ? "Saving…" : "Save role permissions"}</button></div>
      </div>
      <div className="card"><div className="card-body flex flex-col gap-3"><div><h2 className="card-title">Individual user exceptions</h2><p className="mt-1 text-xs text-slate-500">Inherit uses the role setting; Allow or Deny applies only to this user.</p></div><div className="flex flex-wrap items-center gap-3"><label className="text-sm font-semibold" htmlFor="permission-user">Select user</label><select id="permission-user" className="form-input min-w-64" value={selectedUserId} onChange={event => setSelectedUserId(event.target.value)}><option value="">Choose a user</option>{users.filter(user => user.role !== "Admin").map(user => <option key={user.id} value={user.id}>{user.fullName} — {user.role}</option>)}</select>{selectedUser && <span className="text-xs text-slate-500">Role: {selectedUser.role}</span>}</div></div>
        {!selectedUserId ? <p className="p-6 text-sm text-slate-500">Select a non-admin user to configure individual permissions.</p> : userPermissionLoading ? <p className="p-8 text-center text-sm text-slate-500">Loading user permissions…</p> : <div className="overflow-x-auto"><table className="data-table w-full"><thead><tr><th>Module / action</th><th>Permission for this user</th></tr></thead><tbody>{MODULES.flatMap(({ key, label }) => ACTIONS.map(action => { const k = keyOf(key, action); const value = Object.prototype.hasOwnProperty.call(userOverrides, k) ? (userOverrides[k] ? "allow" : "deny") : "inherit"; return <tr key={k}><td className="text-sm text-slate-700">{label} <span className="text-slate-400">/ {action}</span></td><td><select className="form-input max-w-xs" value={value} disabled={userPermissionSaving} onChange={event => setUserOverride(key, action, event.target.value)}><option value="inherit">Inherit role permission</option><option value="allow">Allow</option><option value="deny">Deny</option></select></td></tr> }))}</tbody></table></div>}
        <div className="card-body flex justify-end border-t border-slate-100"><button type="button" className="btn-primary" disabled={!selectedUserId || !selectedUser || selectedUser.role === "Admin" || userPermissionLoading || userPermissionSaving} onClick={() => void saveUserMatrix()}><Save size={15} /> {userPermissionSaving ? "Saving…" : "Save user exceptions"}</button></div>
      </div>
      <p className="text-xs text-slate-500 flex items-center gap-2"><Lock size={14} /> Admin permissions are protected. Individual exceptions take priority over role permissions.</p>
    </div>}

    {activeTab === "audit" && <div className="card overflow-hidden"><div className="card-header"><span className="card-title">Audit Logs</span><div className="flex gap-2"><button className="btn-secondary text-xs py-1">Filter</button><button className="btn-secondary text-xs py-1">Export</button></div></div><div className="overflow-x-auto"><table className="data-table w-full"><thead><tr><th>User</th><th>Action</th><th>Module</th><th>Time</th><th>Risk</th></tr></thead><tbody>{auditLogs.map((log, index) => <tr key={index}><td className="font-semibold text-slate-800">{log.user}</td><td className="text-sm text-slate-600">{log.action}</td><td><span className="badge badge-blue">{log.module}</span></td><td className="text-xs text-slate-400">{log.time}</td><td><span className={riskStyle[log.risk]}>{log.risk}</span></td></tr>)}</tbody></table></div></div>}
    {activeTab === "settings" && <div className="grid grid-cols-1 md:grid-cols-2 gap-4">{systemSettings.map(setting => <div key={setting.category} className="card"><div className="card-body flex items-center gap-4"><div className="p-2.5 rounded-xl" style={{ background: "#E6F7F9" }}><Settings size={16} style={{ color: "#1AACB8" }} /></div><div className="flex-1"><div className="font-bold text-slate-800 text-sm">{setting.category}</div><div className="text-xs text-slate-500">{setting.description}</div></div><button type="button" className="btn-secondary text-xs py-1.5" onClick={() => setActiveTab(setting.category === "User Permissions" ? "permissions" : "users")}>{setting.category === "User Permissions" ? "Manage" : "Configure"}</button></div></div>)}</div>}
  </div>
}
