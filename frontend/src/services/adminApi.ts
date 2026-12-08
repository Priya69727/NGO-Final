import { apiRequest } from "./apiClient"

export const ADMIN_ROLES = [
  "Admin", "Project Manager", "HR", "Staff", "Employee", "Intern", "Volunteer", "Board", "Member",
] as const

export type AdminRole = typeof ADMIN_ROLES[number]
export type PermissionModule =
  | "dashboard" | "projects" | "events" | "beneficiaries" | "people_management"
  | "resources" | "reports" | "communication" | "occasions" | "engagement"
  | "outcomes" | "birthday_project" | "donor_management" | "admin"
export type PermissionAction = "view" | "create" | "edit" | "delete" | "approve"

export interface PermissionItem {
  module: PermissionModule
  action: PermissionAction
  allowed: boolean
}

export interface ManagedUser {
  id: string
  fullName: string
  email: string
  role: AdminRole
}

export interface RolePermissions {
  role: AdminRole
  permissions: PermissionItem[]
}

export interface UserPermissionOverrides {
  userId: string
  overrides: PermissionItem[]
}

export function getManagedUsers(): Promise<ManagedUser[]> {
  return apiRequest<ManagedUser[]>("/admin/users")
}

export function updateManagedUserRole(userId: string, role: AdminRole): Promise<ManagedUser> {
  return apiRequest<ManagedUser>(`/admin/users/${encodeURIComponent(userId)}/role`, {
    method: "PATCH",
    body: JSON.stringify({ role }),
  })
}

export function getRolePermissions(role: AdminRole): Promise<RolePermissions> {
  return apiRequest<RolePermissions>(`/admin/permissions/roles/${encodeURIComponent(role)}`)
}

export function saveRolePermissions(role: AdminRole, permissions: PermissionItem[]): Promise<RolePermissions> {
  return apiRequest<RolePermissions>(`/admin/permissions/roles/${encodeURIComponent(role)}`, {
    method: "PUT",
    body: JSON.stringify({ permissions }),
  })
}

export function getUserPermissionOverrides(userId: string): Promise<UserPermissionOverrides> {
  return apiRequest<UserPermissionOverrides>(`/admin/users/${encodeURIComponent(userId)}/permissions`)
}

export function saveUserPermissionOverrides(userId: string, overrides: PermissionItem[]): Promise<UserPermissionOverrides> {
  return apiRequest<UserPermissionOverrides>(`/admin/users/${encodeURIComponent(userId)}/permissions`, {
    method: "PUT",
    body: JSON.stringify({ overrides }),
  })
}
