from datetime import datetime, timezone
from email.message import EmailMessage
import hashlib
import hmac
import logging
import secrets
import smtplib
from urllib.parse import urlencode

from fastapi import APIRouter, Depends, HTTPException, status
import httpx
import jwt
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.config import get_settings
from app.database import get_db
from app.models import (
    CompanyProfile,
    Customer,
    LoginOTPChallenge,
    Product,
    PurchaseOrder,
    SalesOrder,
    Supplier,
    User,
    Warehouse,
)
from app.schemas import (
    InitialSetupRequest,
    LoginChallengeResponse,
    LoginOTPVerify,
    LoginRequest,
    PasswordResetConfirm,
    PasswordResetRequest,
    SetupStatusOut,
    TokenResponse,
    UserCreate,
    UserOut,
    UserUpdate,
)
from app.security import (
    create_access_token,
    create_password_reset_token,
    get_current_user,
    hash_password,
    require_roles,
    verify_password_reset_token,
    verify_password,
)
from app.services import log_audit

router = APIRouter(prefix="/api", tags=["Auth & Users"])
logger = logging.getLogger(__name__)
LOGIN_OTP_LIFETIME_SECONDS = 300
LOGIN_OTP_MAX_ATTEMPTS = 5


def email_delivery_configured() -> bool:
    settings = get_settings()
    return bool(settings.smtp_host and settings.smtp_from_email)


def send_email(email: str, subject: str, body: str) -> None:
    settings = get_settings()
    if settings.brevo_api_key:
        resp = httpx.post(
            "https://api.brevo.com/v3/smtp/email",
            headers={"api-key": settings.brevo_api_key, "accept": "application/json"},
            json={
                "sender": {"email": settings.smtp_from_email or settings.smtp_username},
                "to": [{"email": email}],
                "subject": subject,
                "textContent": body,
            },
            timeout=15,
        )
        resp.raise_for_status()
        return
    message = EmailMessage()
    message["Subject"] = subject
    message["From"] = settings.smtp_from_email
    message["To"] = email
    message.set_content(body)

    if settings.smtp_port == 465:
        with smtplib.SMTP_SSL(settings.smtp_host, settings.smtp_port, timeout=10) as smtp:
            if settings.smtp_username:
                smtp.login(settings.smtp_username, settings.smtp_password)
            smtp.send_message(message)
        return

    with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=10) as smtp:
        smtp.starttls()
        if settings.smtp_username:
            smtp.login(settings.smtp_username, settings.smtp_password)
        smtp.send_message(message)


def send_password_reset_email(email: str, reset_url: str) -> None:
    send_email(
        email,
        "Reset your Murumba Company Ltd password",
        "A password reset was requested for your Murumba Company Ltd account. "
        f"Use this link within 30 minutes to choose a new password:\n\n{reset_url}\n\n"
        "If you did not request this, you can ignore this email.",
    )


def send_login_otp_email(email: str, code: str) -> None:
    send_email(
        email,
        "Your Murumba Company Ltd sign-in code",
        f"Your sign-in verification code is {code}. It expires in 5 minutes. "
        "If you did not try to sign in, you can ignore this email.",
    )


def _login_otp_hash(challenge_hash: str, code: str) -> str:
    secret = get_settings().jwt_secret.encode("utf-8")
    return hmac.new(secret, f"{challenge_hash}:{code}".encode("utf-8"), hashlib.sha256).hexdigest()


def _mask_email(email: str) -> str:
    local, domain = email.rsplit("@", 1)
    return f"{local[:1]}***@{domain}"


@router.get("/auth/setup-status", response_model=SetupStatusOut)
def get_setup_status(db: Session = Depends(get_db)):
    user_count = db.scalar(select(func.count(User.id))) or 0
    profile = db.get(CompanyProfile, 1)
    return SetupStatusOut(
        needs_setup=(user_count == 0),
        company_name=profile.name if profile else "Murumba Company Ltd",
        counts={
            "skus": db.scalar(select(func.count(Product.id))) or 0,
            "warehouses": db.scalar(select(func.count(Warehouse.id))) or 0,
            "orders": (db.scalar(select(func.count(SalesOrder.id))) or 0)
            + (db.scalar(select(func.count(PurchaseOrder.id))) or 0),
            "suppliers": db.scalar(select(func.count(Supplier.id))) or 0,
            "customers": db.scalar(select(func.count(Customer.id))) or 0,
        },
    )


@router.post("/auth/setup", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def initial_company_setup(payload: InitialSetupRequest, db: Session = Depends(get_db)):
    existing_users = db.scalar(select(func.count(User.id))) or 0
    if existing_users > 0:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="System is already initialized. Please sign in with an existing account.",
        )

    profile = db.get(CompanyProfile, 1)
    if profile is None:
        profile = CompanyProfile(id=1)
        db.add(profile)

    profile.name = payload.company_name.strip()
    profile.legal_name = payload.legal_name.strip() or payload.company_name.strip()
    profile.tax_id = payload.tax_id.strip()
    profile.email = payload.company_email.strip() or payload.admin_email.strip()
    profile.phone = payload.company_phone.strip()
    profile.address = payload.company_address.strip()
    profile.currency = payload.currency.strip().upper() or "USD"
    profile.default_tax_rate = payload.default_tax_rate

    admin_user = User(
        username=payload.admin_username.strip(),
        email=payload.admin_email.strip(),
        full_name=payload.admin_full_name.strip(),
        password_hash=hash_password(payload.admin_password),
        role="admin",
        is_active=True,
        last_login_at=datetime.now(timezone.utc),
    )
    db.add(admin_user)
    db.flush()

    log_audit(
        db,
        user=admin_user,
        action="SYSTEM_SETUP",
        entity_type="company_profile",
        entity_id=1,
        summary=f"Initialized company '{profile.name}' and primary admin '{admin_user.username}'",
    )
    db.commit()
    db.refresh(admin_user)

    token = create_access_token(admin_user.id, admin_user.username, admin_user.role)
    return TokenResponse(access_token=token, user=UserOut.model_validate(admin_user))


@router.post("/auth/login", response_model=LoginChallengeResponse, status_code=status.HTTP_202_ACCEPTED)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.username == payload.username.strip()))
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username or password",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is disabled. Contact an administrator.",
        )

    if not email_delivery_configured():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Sign-in email is not configured. Contact your system administrator.",
        )

    now = int(datetime.now(timezone.utc).timestamp())
    challenge_token = secrets.token_urlsafe(32)
    challenge_hash = hashlib.sha256(challenge_token.encode("utf-8")).hexdigest()
    code = f"{secrets.randbelow(1_000_000):06d}"
    db.execute(
        update(LoginOTPChallenge)
        .where(LoginOTPChallenge.user_id == user.id, LoginOTPChallenge.consumed_at.is_(None))
        .values(consumed_at=now)
    )
    db.add(
        LoginOTPChallenge(
            user_id=user.id,
            challenge_hash=challenge_hash,
            code_hash=_login_otp_hash(challenge_hash, code),
            expires_at=now + LOGIN_OTP_LIFETIME_SECONDS,
        )
    )
    db.flush()
    try:
        send_login_otp_email(user.email, code)
    except Exception as exc:
        db.rollback()
        logger.exception("Unable to send sign-in verification email")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Unable to send sign-in code. Please try again later.",
        ) from exc

    db.commit()
    return LoginChallengeResponse(
        challenge_token=challenge_token,
        destination=_mask_email(user.email),
    )


@router.post("/auth/login/verify-otp", response_model=TokenResponse)
def verify_login_otp(payload: LoginOTPVerify, db: Session = Depends(get_db)):
    now = int(datetime.now(timezone.utc).timestamp())
    challenge_hash = hashlib.sha256(payload.challenge_token.encode("utf-8")).hexdigest()
    challenge = db.scalar(
        select(LoginOTPChallenge)
        .where(LoginOTPChallenge.challenge_hash == challenge_hash)
        .with_for_update()
    )
    invalid_otp = HTTPException(status_code=401, detail="Invalid or expired sign-in code")
    if (
        challenge is None
        or challenge.consumed_at is not None
        or challenge.expires_at <= now
        or challenge.attempts >= LOGIN_OTP_MAX_ATTEMPTS
    ):
        raise invalid_otp

    expected_hash = _login_otp_hash(challenge_hash, payload.code)
    if not hmac.compare_digest(challenge.code_hash, expected_hash):
        challenge.attempts += 1
        if challenge.attempts >= LOGIN_OTP_MAX_ATTEMPTS:
            challenge.consumed_at = now
        db.commit()
        raise invalid_otp

    user = db.get(User, challenge.user_id)
    if user is None or not user.is_active:
        challenge.consumed_at = now
        db.commit()
        raise invalid_otp

    challenge.consumed_at = now
    user.last_login_at = datetime.now(timezone.utc)
    log_audit(
        db,
        user=user,
        action="LOGIN",
        entity_type="user",
        entity_id=user.id,
        summary=f"User {user.username} ({user.role}) signed in",
    )
    db.commit()
    db.refresh(user)

    token = create_access_token(user.id, user.username, user.role)
    return TokenResponse(access_token=token, user=UserOut.model_validate(user))


@router.post("/auth/password/forgot", status_code=status.HTTP_202_ACCEPTED)
def request_password_reset(payload: PasswordResetRequest, db: Session = Depends(get_db)):
    if not email_delivery_configured():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Password reset email is not configured. Contact your system administrator.",
        )

    user = db.scalar(select(User).where(func.lower(User.email) == payload.email.strip().lower()))
    if user is not None and user.is_active:
        token = create_password_reset_token(user.id, user.password_hash)
        settings = get_settings()
        reset_url = f"{settings.frontend_url.rstrip('/')}?{urlencode({'reset_token': token})}"
        try:
            send_password_reset_email(user.email, reset_url)
        except Exception:
            logger.exception("Unable to send password reset email")

    return {"message": "If an active account uses that email, a password reset link will be sent."}


@router.post("/auth/password/reset")
def reset_password(payload: PasswordResetConfirm, db: Session = Depends(get_db)):
    try:
        token_payload = jwt.decode(
            payload.token,
            get_settings().jwt_secret,
            algorithms=[get_settings().jwt_algorithm],
        )
        user_id = int(token_payload["sub"])
    except (jwt.PyJWTError, KeyError, TypeError, ValueError) as exc:
        raise HTTPException(status_code=400, detail="Invalid or expired password reset link") from exc

    user = db.get(User, user_id)
    if user is None or not user.is_active or not verify_password_reset_token(
        payload.token, user.id, user.password_hash
    ):
        raise HTTPException(status_code=400, detail="Invalid or expired password reset link")

    user.password_hash = hash_password(payload.new_password)
    log_audit(
        db,
        user=user,
        action="PASSWORD_RESET",
        entity_type="user",
        entity_id=user.id,
        summary=f"Password reset for user {user.username}",
    )
    db.commit()
    return {"message": "Password updated. You can now sign in with your new password."}


@router.get("/auth/me", response_model=UserOut)
def get_me(current_user: User = Depends(get_current_user)):
    return current_user


@router.get("/users", response_model=list[UserOut])
def list_users(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin")),
):
    return list(db.scalars(select(User).order_by(User.id)))


@router.post("/users", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def create_user(
    payload: UserCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin")),
):
    if db.scalar(select(User).where(User.username == payload.username)):
        raise HTTPException(status_code=400, detail="Username already exists")
    if db.scalar(select(User).where(User.email == payload.email)):
        raise HTTPException(status_code=400, detail="Email already exists")

    user = User(
        username=payload.username.strip(),
        email=payload.email.strip(),
        full_name=payload.full_name.strip(),
        password_hash=hash_password(payload.password),
        role=payload.role,
        employee_id=payload.employee_id,
        is_active=True,
    )
    db.add(user)
    db.flush()
    log_audit(
        db,
        user=current_user,
        action="CREATE",
        entity_type="user",
        entity_id=user.id,
        summary=f"Created user account {user.username} with role {user.role}",
    )
    db.commit()
    db.refresh(user)
    return user


@router.patch("/users/{user_id}", response_model=UserOut)
def update_user(
    user_id: int,
    payload: UserUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin")),
):
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=404, detail="User not found")

    if payload.email is not None:
        user.email = payload.email.strip()
    if payload.full_name is not None:
        user.full_name = payload.full_name.strip()
    if payload.role is not None:
        user.role = payload.role
    if payload.is_active is not None:
        if user.id == current_user.id and not payload.is_active:
            raise HTTPException(status_code=400, detail="You cannot disable your own active admin account")
        user.is_active = payload.is_active
    if payload.employee_id is not None:
        user.employee_id = payload.employee_id
    if payload.password:
        user.password_hash = hash_password(payload.password)

    log_audit(
        db,
        user=current_user,
        action="UPDATE",
        entity_type="user",
        entity_id=user.id,
        summary=f"Updated user account {user.username} (role={user.role}, active={user.is_active})",
    )
    db.commit()
    db.refresh(user)
    return user
