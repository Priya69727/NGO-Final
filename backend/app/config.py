import os
from pathlib import Path
from pydantic import field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_env_file = Path(__file__).resolve().parent.parent / ".env"

_PLACEHOLDER_MARKERS = {
    "your-email@example.com",
    "your-app-password",
    "smtp.example.org",
    "changeme",
    "replace-me",
}


class Settings(BaseSettings):
    environment: str = "development"
    database_url: str
    jwt_secret: str
    jwt_expire_minutes: int = 10080
    session_cookie_secure: bool = False
    app_origin: str = "http://localhost:5174"
    # Comma-separated extra browser origins allowed to call the API (the Volunteer Portal).
    portal_origins: str = (
        "http://localhost:5175,http://127.0.0.1:5175,"
        "http://localhost:8443,http://127.0.0.1:8443"
    )
    host: str = "127.0.0.1"
    port: int = 8000
    ngo_name: str = "Hope Foundation"
    email_enabled: bool = True
    email_provider: str = "smtp"
    email_api_key: str = ""
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_username: str = ""
    smtp_password: str = ""
    smtp_from_email: str = ""
    smtp_from_name: str = "Hope Foundation"
    smtp_use_tls: bool = True
    smtp_use_ssl: bool = False
    smtp_timeout_seconds: int = 15
    email_max_retries: int = 3
    whatsapp_enabled: bool = True
    whatsapp_provider: str = "meta_cloud"
    whatsapp_api_version: str = "v21.0"
    whatsapp_phone_number_id: str = ""
    whatsapp_access_token: str = ""
    whatsapp_template_name: str = ""
    whatsapp_template_language: str = "en"
    whatsapp_default_region: str = "IN"
    twilio_account_sid: str = ""
    twilio_auth_token: str = ""
    twilio_whatsapp_from: str = ""
    whatsapp_webhook_url: str = ""
    whatsapp_timeout_seconds: int = 15
    whatsapp_max_retries: int = 3

    model_config = SettingsConfigDict(env_file=(_env_file, ".env"), env_file_encoding="utf-8", case_sensitive=False)

    @model_validator(mode="after")
    def validate_production_settings(self):
        if self.environment not in {"development", "test", "production"}:
            raise ValueError("ENVIRONMENT must be development, test, or production")
        if self.environment == "production" and not self.session_cookie_secure:
            raise ValueError("SESSION_COOKIE_SECURE must be true in production")
        if self.smtp_use_tls and self.smtp_use_ssl:
            raise ValueError("SMTP_USE_TLS and SMTP_USE_SSL cannot both be true")
        if self.email_provider not in {"smtp", "resend", "sendgrid", "brevo"}:
            raise ValueError("EMAIL_PROVIDER must be smtp, resend, sendgrid, or brevo")
        if self.whatsapp_provider not in {"meta_cloud", "twilio", "webhook"}:
            raise ValueError("WHATSAPP_PROVIDER must be meta_cloud, twilio, or webhook")
        return self

    @field_validator("email_max_retries", "whatsapp_max_retries")
    @classmethod
    def validate_email_max_retries(cls, value: int) -> int:
        if not 1 <= value <= 10:
            raise ValueError("Retry counts must be between 1 and 10")
        return value

    @field_validator("smtp_port")
    @classmethod
    def validate_smtp_port(cls, value: int) -> int:
        if not 1 <= value <= 65535:
            raise ValueError("SMTP_PORT must be between 1 and 65535")
        return value

    @field_validator("jwt_secret")
    @classmethod
    def validate_jwt_secret(cls, value: str) -> str:
        if len(value) < 32:
            raise ValueError("JWT_SECRET must contain at least 32 characters")
        return value

    @field_validator("jwt_expire_minutes")
    @classmethod
    def validate_jwt_expiry(cls, value: int) -> int:
        if not 5 <= value <= 43200:
            raise ValueError("JWT_EXPIRE_MINUTES must be between 5 and 43200")
        return value


settings = Settings()

_last_env_mtime: float | None = _env_file.stat().st_mtime if _env_file.exists() else None
_NOTIFICATION_FIELDS = (
    "ngo_name",
    "email_enabled",
    "email_provider",
    "email_api_key",
    "smtp_host",
    "smtp_port",
    "smtp_username",
    "smtp_password",
    "smtp_from_email",
    "smtp_from_name",
    "smtp_use_tls",
    "smtp_use_ssl",
    "smtp_timeout_seconds",
    "email_max_retries",
    "whatsapp_enabled",
    "whatsapp_provider",
    "whatsapp_api_version",
    "whatsapp_phone_number_id",
    "whatsapp_access_token",
    "whatsapp_template_name",
    "whatsapp_template_language",
    "whatsapp_default_region",
    "twilio_account_sid",
    "twilio_auth_token",
    "twilio_whatsapp_from",
    "whatsapp_webhook_url",
    "whatsapp_timeout_seconds",
    "whatsapp_max_retries",
)


def is_placeholder_secret(value: str | None) -> bool:
    cleaned = (value or "").strip().lower()
    return not cleaned or cleaned in _PLACEHOLDER_MARKERS


def sync_notification_settings_from_env() -> None:
    """Reload Email/WhatsApp keys if backend/.env was modified on disk (skipped under pytest)."""
    global _last_env_mtime
    if "PYTEST_CURRENT_TEST" in os.environ or not _env_file.exists():
        return
    try:
        current_mtime = _env_file.stat().st_mtime
    except OSError:
        return
    if _last_env_mtime is not None and current_mtime == _last_env_mtime:
        return
    try:
        fresh = Settings()
    except Exception:
        return
    for field in _NOTIFICATION_FIELDS:
        setattr(settings, field, getattr(fresh, field))
    _last_env_mtime = current_mtime


def notification_configuration_status() -> dict[str, object]:
    """Return non-secret configuration readiness for Email & WhatsApp channels."""
    sync_notification_settings_from_env()

    email_provider = (settings.email_provider or "smtp").strip().lower()
    email_ready = False
    email_hint = ""
    if not settings.email_enabled:
        email_hint = "Email delivery is disabled (EMAIL_ENABLED=false)."
    elif email_provider == "smtp":
        host = settings.smtp_host.strip()
        from_addr = settings.smtp_from_email.strip()
        user = settings.smtp_username.strip()
        pwd = settings.smtp_password.strip()
        if is_placeholder_secret(host) or is_placeholder_secret(from_addr):
            email_hint = "One-time NGO sender setup: set SMTP_HOST and SMTP_FROM_EMAIL in backend/.env."
        elif "gmail.com" in host.lower() and (is_placeholder_secret(user) or is_placeholder_secret(pwd)):
            email_hint = "One-time NGO sender setup: replace SMTP_USERNAME and SMTP_PASSWORD placeholders in backend/.env with your NGO's Gmail & App Password (donor emails are read automatically from each donation)."
        elif user and is_placeholder_secret(pwd):
            email_hint = "One-time NGO sender setup: replace SMTP_PASSWORD placeholder in backend/.env with the NGO sender's real SMTP password."
        else:
            email_ready = True
            email_hint = f"Ready via SMTP ({host}:{settings.smtp_port})"
    else:
        if is_placeholder_secret(settings.email_api_key) or is_placeholder_secret(settings.smtp_from_email):
            email_hint = f"One-time NGO sender setup: set EMAIL_API_KEY and SMTP_FROM_EMAIL in backend/.env for {email_provider}."
        else:
            email_ready = True
            email_hint = f"Ready via {email_provider}"

    wa_provider = (settings.whatsapp_provider or "meta_cloud").strip().lower()
    wa_ready = False
    wa_hint = ""
    if not settings.whatsapp_enabled:
        wa_hint = "WhatsApp delivery is disabled (WHATSAPP_ENABLED=false)."
    elif wa_provider == "meta_cloud":
        if is_placeholder_secret(settings.whatsapp_phone_number_id) or is_placeholder_secret(settings.whatsapp_access_token):
            wa_hint = "One-time NGO Business sender setup: set WHATSAPP_PHONE_NUMBER_ID (your NGO Meta Business Phone ID, not the donor's number) and WHATSAPP_ACCESS_TOKEN in backend/.env."
        else:
            wa_ready = True
            wa_hint = "Ready via Meta WhatsApp Cloud API"
    elif wa_provider == "twilio":
        if (
            is_placeholder_secret(settings.twilio_account_sid)
            or is_placeholder_secret(settings.twilio_auth_token)
            or is_placeholder_secret(settings.twilio_whatsapp_from)
        ):
            wa_hint = "Set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_WHATSAPP_FROM in backend/.env."
        else:
            wa_ready = True
            wa_hint = "Ready via Twilio WhatsApp API"
    elif wa_provider == "webhook":
        if is_placeholder_secret(settings.whatsapp_webhook_url):
            wa_hint = "Set WHATSAPP_WEBHOOK_URL in backend/.env."
        else:
            wa_ready = True
            wa_hint = "Ready via WhatsApp Webhook"

    return {
        "emailEnabled": settings.email_enabled,
        "emailProvider": email_provider,
        "emailConfigured": email_ready,
        "emailHint": email_hint,
        "whatsappEnabled": settings.whatsapp_enabled,
        "whatsappProvider": wa_provider,
        "whatsappConfigured": wa_ready,
        "whatsappHint": wa_hint,
    }
