from datetime import UTC, datetime
import logging

from fastapi import APIRouter, Depends, File, HTTPException, Request, Response, UploadFile, status
from fastapi.responses import FileResponse, JSONResponse
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.db import get_db
from app.core.rate_limit import (
    clear_login_failures,
    ensure_login_not_locked,
    rate_limit,
    record_login_failure,
)
from app.core.settings import get_settings
from app.core.security import (
    create_access_token,
    create_remember_token,
    hash_password,
    hash_remember_token,
    password_fingerprint,
    verify_password,
)
from app.models.entities import RememberSession, User
from app.repositories.user_repository import UserRepository
from app.schemas.auth import (
    ChangePasswordRequest,
    CurrentUserResponse,
    EnrollmentTokenResponse,
    LoginRequest,
    TokenResponse,
    TwoFactorRequiredResponse,
    TwoFactorSetup,
    UpdateCurrentUserRequest,
)
from app.services.auth_service import AuthService
from app.services.avatar_service import avatar_file_response
from app.services.two_factor_service import TwoFactorService, create_setup

router = APIRouter(prefix="/auth", tags=["auth"])
logger = logging.getLogger(__name__)


def _set_access_cookie(response: Response, token: str) -> None:
    settings = get_settings()
    response.set_cookie(
        key=settings.auth_cookie_name, value=token,
        max_age=settings.access_token_ttl_minutes * 60,
        httponly=True, secure=settings.auth_cookie_secure,
        samesite=settings.auth_cookie_samesite, path="/",
    )


def _revoke_current_remember_session(request: Request, db: Session) -> None:
    token = request.cookies.get(get_settings().remember_cookie_name)
    if token:
        session = (
            db.query(RememberSession)
            .filter(RememberSession.token_hash == hash_remember_token(token))
            .first()
        )
        if session and session.revoked_at is None:
            session.revoked_at = datetime.now(UTC)
            db.commit()


def _delete_remember_cookie(response: Response) -> None:
    response.delete_cookie(
        key=get_settings().remember_cookie_name, path="/", secure=True, samesite="lax",
    )


@router.post(
    "/login",
    response_model=EnrollmentTokenResponse | TokenResponse,
    responses={202: {"model": TwoFactorRequiredResponse}},
    dependencies=[Depends(rate_limit)],
)
def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> TokenResponse | Response:
    settings = get_settings()
    response.headers["Cache-Control"] = "no-store"
    ensure_login_not_locked(db, payload.username)
    user = AuthService(db).authenticate_password(payload.username, payload.password)
    if user is None:
        record_login_failure(db, payload.username)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid credentials"
        )
    user_id, password_hash = user.id, user.password_hash
    recovery_codes = None
    two_factor = TwoFactorService(db, user)
    if user.needs_two_factor_enrollment:
        if payload.code is None:
            secret, setup_token = create_setup(user)
            return _two_factor_required(TwoFactorSetup(secret=secret, setup_token=setup_token))
        enrollment = two_factor.enable(payload.setup_token or "", payload.code, payload.password)
        if enrollment is None:
            record_login_failure(db, payload.username)
            raise HTTPException(status_code=401, detail="Invalid verification code or expired setup")
        password_hash, recovery_codes = enrollment
    elif user.totp_secret:
        if payload.code is None:
            return _two_factor_required()
        if payload.setup_token is not None or not two_factor.consume_code(payload.code):
            record_login_failure(db, payload.username)
            raise HTTPException(status_code=401, detail="Invalid verification code")

    clear_login_failures(db, payload.username)
    token = create_access_token(user_id, password_hash)
    _revoke_current_remember_session(request, db)
    if request.cookies.get(settings.remember_cookie_name):
        _delete_remember_cookie(response)
    _set_access_cookie(response, token)
    if payload.remember_me:
        remember_token = create_remember_token()
        session = RememberSession(
            user_id=user_id,
            token_hash=hash_remember_token(remember_token),
            password_fingerprint=password_fingerprint(password_hash),
            user_agent=request.headers.get("user-agent"),
            ip_address=request.client.host if request.client else None,
        )
        try:
            db.add(session)
            db.commit()
        except SQLAlchemyError as exc:
            db.rollback()
            logger.warning(
                "Remember-session persistence failed during login; continuing with normal session only. "
                "Check whether migration 20260609_0022 and the remember_sessions table are present.",
                extra={
                    "remember_session_persistence_failed": True,
                    "exception_type": exc.__class__.__name__,
                },
            )
        else:
            response.set_cookie(
                key=settings.remember_cookie_name,
                value=remember_token,
                max_age=settings.remember_cookie_max_age_days * 24 * 60 * 60,
                httponly=True,
                secure=True,
                samesite="lax",
                path="/",
            )
    if recovery_codes is not None:
        return EnrollmentTokenResponse(access_token=token, recovery_codes=recovery_codes)
    return TokenResponse(access_token=token)


def _two_factor_required(setup: TwoFactorSetup | None = None) -> JSONResponse:
    return JSONResponse(
        status_code=202,
        content=TwoFactorRequiredResponse(setup=setup).model_dump(),
        headers={"Cache-Control": "no-store"},
    )


@router.post("/logout")
def logout(
    request: Request, response: Response, db: Session = Depends(get_db)
) -> dict[str, str]:
    settings = get_settings()
    _revoke_current_remember_session(request, db)
    response.delete_cookie(
        key=settings.auth_cookie_name,
        path="/",
        secure=settings.auth_cookie_secure,
        samesite=settings.auth_cookie_samesite,
    )
    _delete_remember_cookie(response)
    return {"status": "ok"}


@router.get("/me", response_model=CurrentUserResponse)
def me(current: User = Depends(get_current_user)) -> CurrentUserResponse:
    return CurrentUserResponse(
        id=current.id,
        username=current.username,
        full_name=current.full_name,
        email=current.email,
        is_admin=current.is_admin,
        theme_preference=current.theme_preference,
        has_avatar=bool(current.avatar_path),
    )


@router.patch("/me", response_model=CurrentUserResponse)
def update_me(
    payload: UpdateCurrentUserRequest,
    db: Session = Depends(get_db),
    current: User = Depends(get_current_user),
) -> CurrentUserResponse:
    user_repo = UserRepository(db)
    if payload.email:
        user_with_email = user_repo.get_by_email(payload.email)
        if user_with_email and user_with_email.id != current.id:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Email already in use",
            )

    updated = user_repo.update_current_user(
        current,
        full_name=payload.full_name,
        email=payload.email,
        theme_preference=payload.theme_preference or current.theme_preference,
    )
    return CurrentUserResponse(
        id=updated.id,
        username=updated.username,
        full_name=updated.full_name,
        email=updated.email,
        is_admin=updated.is_admin,
        theme_preference=updated.theme_preference,
        has_avatar=bool(updated.avatar_path),
    )


@router.post("/me/avatar", response_model=CurrentUserResponse)
async def upload_my_avatar(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current: User = Depends(get_current_user),
) -> CurrentUserResponse:
    settings = get_settings()
    content = await file.read(settings.avatar_max_bytes + 1)
    if len(content) > settings.avatar_max_bytes:
        raise HTTPException(status_code=400, detail="Avatar file too large")
    if len(content) == 0:
        raise HTTPException(status_code=400, detail="Empty upload is not allowed")
    if file.content_type != "image/png":
        raise HTTPException(
            status_code=400,
            detail="Avatar must be a PNG image",
        )

    avatars_dir = settings.storage_root / settings.uploads_dir / "avatars"
    avatars_dir.mkdir(parents=True, exist_ok=True)
    avatar_path = avatars_dir / f"{current.id}.png"
    avatar_path.write_bytes(content)

    current.avatar_path = str(avatar_path)
    db.add(current)
    db.commit()
    db.refresh(current)

    return CurrentUserResponse(
        id=current.id,
        username=current.username,
        full_name=current.full_name,
        email=current.email,
        is_admin=current.is_admin,
        theme_preference=current.theme_preference,
        has_avatar=True,
    )


@router.get("/me/avatar")
def get_my_avatar(current: User = Depends(get_current_user)) -> FileResponse:
    return avatar_file_response(current)


@router.patch("/me/password")
def change_my_password(
    payload: ChangePasswordRequest,
    response: Response,
    db: Session = Depends(get_db),
    current: User = Depends(get_current_user),
) -> dict[str, str]:
    if not verify_password(payload.current_password, current.password_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect",
        )

    password_hash = hash_password(payload.new_password)
    if not UserRepository(db).update_password(current, password_hash, require_current_hash=True):
        raise HTTPException(status_code=409, detail="Account credentials changed")
    _delete_remember_cookie(response)
    _set_access_cookie(response, create_access_token(current.id, password_hash))
    return {"status": "ok"}
