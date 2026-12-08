from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import delete, func, select

from app.dependencies import DbSession, require_roles
from app.models import RolePermission, User, UserPermissionOverride
from app.schemas import (
    AdminRoleUpdateRequest,
    RolePermissionsResponse,
    UpdateRolePermissionsRequest,
    UpdateUserPermissionOverridesRequest,
    UserPermissionOverridesResponse,
    UserResponse,
)

router = APIRouter(prefix="/api/admin", tags=["administration"])
AdminUser = Annotated[User, Depends(require_roles("Admin"))]


@router.get("/users", response_model=list[UserResponse])
def list_users(_admin: AdminUser, db: DbSession):
    return db.scalars(select(User).order_by(User.created_at.desc())).all()


@router.patch("/users/{user_id}/role", response_model=UserResponse)
def update_user_role(user_id: UUID, body: AdminRoleUpdateRequest, admin: AdminUser, db: DbSession) -> User:
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")
    if user.id == admin.id:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You cannot change your own role. Ask another administrator to do this.",
        )
    if user.role == "Admin" and body.role != "Admin" and user.is_active:
        active_admins = db.scalar(
            select(func.count()).select_from(User).where(User.role == "Admin", User.is_active.is_(True))
        )
        if active_admins <= 1:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="The last active administrator cannot be demoted.",
            )
    user.role = body.role
    db.commit()
    db.refresh(user)
    return user


@router.get("/permissions/roles/{role}", response_model=RolePermissionsResponse)
def get_role_permissions(role: str, _admin: AdminUser, db: DbSession):
    rows = db.scalars(select(RolePermission).where(RolePermission.role == role)).all()
    return {"role": role, "permissions": rows}


@router.put("/permissions/roles/{role}", response_model=RolePermissionsResponse)
def save_role_permissions(
    role: str,
    body: UpdateRolePermissionsRequest,
    _admin: AdminUser,
    db: DbSession,
):
    allowed_roles = {"Admin", "Project Manager", "HR", "Staff", "Employee", "Intern", "Volunteer", "Board", "Member"}
    if role not in allowed_roles:
        raise HTTPException(status_code=422, detail="Unknown role.")
    if role == "Admin":
        raise HTTPException(status_code=409, detail="Administrator permissions are always enabled and cannot be restricted here.")

    scopes = [(item.module, item.action) for item in body.permissions]
    if len(scopes) != len(set(scopes)):
        raise HTTPException(status_code=422, detail="Duplicate module/action permission entries are not allowed.")

    db.execute(delete(RolePermission).where(RolePermission.role == role))
    db.add_all([
        RolePermission(role=role, module=item.module, action=item.action, allowed=item.allowed)
        for item in body.permissions
    ])
    db.commit()
    return {"role": role, "permissions": body.permissions}


@router.get("/users/{user_id}/permissions", response_model=UserPermissionOverridesResponse)
def get_user_permission_overrides(user_id: UUID, _admin: AdminUser, db: DbSession):
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=404, detail="User not found.")
    rows = db.scalars(select(UserPermissionOverride).where(UserPermissionOverride.user_id == user_id)).all()
    return {"user_id": user_id, "overrides": rows}


@router.put("/users/{user_id}/permissions", response_model=UserPermissionOverridesResponse)
def save_user_permission_overrides(
    user_id: UUID,
    body: UpdateUserPermissionOverridesRequest,
    _admin: AdminUser,
    db: DbSession,
):
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=404, detail="User not found.")
    if user.role == "Admin":
        raise HTTPException(status_code=409, detail="Individual overrides cannot restrict or modify an administrator.")

    scopes = [(item.module, item.action) for item in body.overrides]
    if len(scopes) != len(set(scopes)):
        raise HTTPException(status_code=422, detail="Duplicate module/action overrides are not allowed.")

    db.execute(delete(UserPermissionOverride).where(UserPermissionOverride.user_id == user_id))
    db.add_all([
        UserPermissionOverride(user_id=user_id, module=item.module, action=item.action, allowed=item.allowed)
        for item in body.overrides
    ])
    db.commit()
    return {"user_id": user_id, "overrides": body.overrides}
