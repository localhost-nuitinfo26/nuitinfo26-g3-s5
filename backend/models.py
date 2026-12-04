"""Relational model. All persisted timestamps represent UTC."""
from datetime import datetime, timezone
from enum import Enum

from sqlalchemy import Boolean, CheckConstraint, DateTime, DDL, Enum as SAEnum, ForeignKey, Index, Integer, String, Text, event
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column
from sqlalchemy.types import TypeDecorator


def utcnow():
    return datetime.now(timezone.utc)


class UTCDateTime(TypeDecorator):
    impl = DateTime
    cache_ok = True

    def process_bind_param(self, value, dialect):
        if value is None:
            return None
        if value.tzinfo is None or value.utcoffset() is None:
            raise ValueError("A timezone-aware timestamp is required")
        return value.astimezone(timezone.utc).replace(tzinfo=None)

    def process_result_value(self, value, dialect):
        return value.replace(tzinfo=timezone.utc) if value else None


class Base(DeclarativeBase):
    pass


class Role(str, Enum):
    HR = "HR"
    IT = "IT"
    MANAGER = "MANAGER"
    EMPLOYEE = "EMPLOYEE"


class Status(str, Enum):
    REQUESTED = "REQUESTED"
    PENDING_IT_CHECK = "PENDING_IT_CHECK"
    ON_HOLD_HARDWARE = "ON_HOLD_HARDWARE"
    ACCOUNT_PROVISIONED = "ACCOUNT_PROVISIONED"
    ACTIVE = "ACTIVE"
    REJECTED = "REJECTED"
    OFFBOARDING_INITIATED = "OFFBOARDING_INITIATED"
    MAILBOX_MONITORING = "MAILBOX_MONITORING"
    REMINDER_SENT = "REMINDER_SENT"
    CLOSED = "CLOSED"


class NotificationType(str, Enum):
    INFO = "INFO"
    ACTION_REQUIRED = "ACTION_REQUIRED"
    WARNING_CLOSURE = "WARNING_CLOSURE"
    SUMMARY = "SUMMARY"


def enum_column(enum):
    return SAEnum(enum, native_enum=False, create_constraint=True, validate_strings=True)


class User(Base):
    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint("mailbox_retention_days BETWEEN 0 AND 3650"),
        CheckConstraint("preferred_language IN ('FR', 'EN')"),
        CheckConstraint("manager_id IS NULL OR manager_id != id"),
        Index("ix_users_reminders", "status", "mailbox_end_date"),
    )
    id: Mapped[int] = mapped_column(primary_key=True)
    full_name: Mapped[str] = mapped_column(String(200))
    email: Mapped[str] = mapped_column(String(254), unique=True)
    role: Mapped[Role] = mapped_column(enum_column(Role), default=Role.EMPLOYEE)
    department: Mapped[str | None] = mapped_column(String(120))
    country: Mapped[str | None] = mapped_column(String(100))
    timezone: Mapped[str] = mapped_column(String(100), default="UTC")
    preferred_language: Mapped[str] = mapped_column(String(2), default="EN")
    manager_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), index=True)
    status: Mapped[Status] = mapped_column(enum_column(Status), default=Status.REQUESTED)
    hardware_available: Mapped[bool | None] = mapped_column(Boolean)
    investment_ticket_ref: Mapped[str | None] = mapped_column(String(64), unique=True)
    start_date: Mapped[datetime | None] = mapped_column(UTCDateTime)
    departure_date: Mapped[datetime | None] = mapped_column(UTCDateTime)
    mailbox_retention_days: Mapped[int] = mapped_column(Integer, default=30)
    mailbox_end_date: Mapped[datetime | None] = mapped_column(UTCDateTime)
    it_closure_confirmed: Mapped[bool] = mapped_column(Boolean, default=False)
    manager_closure_confirmed: Mapped[bool] = mapped_column(Boolean, default=False)
    mailbox_archived_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    password_hash: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, onupdate=utcnow)
    version: Mapped[int] = mapped_column(Integer, default=1)
    __mapper_args__ = {"version_id_col": version}


class AuditLog(Base):
    __tablename__ = "audit_logs"
    id: Mapped[int] = mapped_column(primary_key=True)
    target_user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    # NULL + SYSTEM is reserved for a scheduled job, never an unauthenticated client.
    actor_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    actor_role: Mapped[str] = mapped_column(String(20))
    action: Mapped[str] = mapped_column(String(80))
    previous_status: Mapped[str | None] = mapped_column(String(40))
    new_status: Mapped[str] = mapped_column(String(40))
    comment: Mapped[str | None] = mapped_column(Text)
    timestamp: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)


class Notification(Base):
    __tablename__ = "notifications"
    __table_args__ = (Index("ix_notifications_inbox", "recipient_id", "is_read", "id"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    recipient_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    target_user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    title: Mapped[str] = mapped_column(String(200))
    message: Mapped[str] = mapped_column(Text)
    type: Mapped[NotificationType] = mapped_column(enum_column(NotificationType))
    is_read: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)


class AuthSession(Base):
    __tablename__ = "auth_sessions"
    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    expires_at: Mapped[datetime] = mapped_column(UTCDateTime, index=True)


class LoginAttempt(Base):
    __tablename__ = "login_attempts"
    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(254), index=True)
    address: Mapped[str] = mapped_column(String(100), index=True)
    timestamp: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, index=True)


class OnboardingStep(Base):
    """Employee-owned checklist; composite key makes repeat writes idempotent."""
    __tablename__ = "onboarding_steps"
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), primary_key=True)
    key: Mapped[str] = mapped_column(String(30), primary_key=True)
    completed: Mapped[bool] = mapped_column(Boolean, default=False)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)


# Initial schema creation also installs protection for CLI init-db.
for operation in ('UPDATE', 'DELETE'):
    event.listen(AuditLog.__table__, 'after_create', DDL(
        f"CREATE TRIGGER IF NOT EXISTS audit_logs_no_{operation.lower()} "
        f"BEFORE {operation} ON audit_logs BEGIN "
        "SELECT RAISE(ABORT, 'Audit history is append-only'); END"
    ).execute_if(dialect='sqlite'))
