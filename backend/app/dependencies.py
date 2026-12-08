from typing import Annotated

from fastapi import Cookie, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import RolePermission, User, UserPermissionOverride
from app.security import get_session_user

DbSession = Annotated[Session, Depends(get_db)]


def get_current_user(
    db: DbSession,
    token: Annotated[str | None, Cookie(alias="ngo_session")] = None,
) -> User:
    session_user = get_session_user(db, token)
    if session_user is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Sign in to continue.")
    user = session_user[0]
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Your account is inactive.")
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


def require_roles(*roles: str):
    def dependency(user: CurrentUser) -> User:
        if user.role not in roles:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You do not have permission to perform this action.")
        return user
    return dependency


def has_permission(db: Session, user: User, module: str, action: str) -> bool:
    """Admin bypass; user-specific override first; role permission second; deny by default."""
    if not user.is_active:
        return False
    if user.role == "Admin":
        return True

    override = db.scalar(
        select(UserPermissionOverride.allowed).where(
            UserPermissionOverride.user_id == user.id,
            UserPermissionOverride.module == module,
            UserPermissionOverride.action == action,
        )
    )
    if override is not None:
        return bool(override)

    role_allowed = db.scalar(
        select(RolePermission.allowed).where(
            RolePermission.role == user.role,
            RolePermission.module == module,
            RolePermission.action == action,
        )
    )
    return bool(role_allowed) if role_allowed is not None else False


def require_permission(module: str, action: str = "view"):
    def dependency(user: CurrentUser, db: DbSession) -> User:
        if not has_permission(db, user, module, action):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"You do not have {action} permission for {module.replace('_', ' ')}.",
            )
        return user
    return dependency
