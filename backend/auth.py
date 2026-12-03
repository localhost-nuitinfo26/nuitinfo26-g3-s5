import hashlib
import secrets
from datetime import timedelta
from functools import wraps

from flask import g, request
from sqlalchemy import delete, func, or_, select
from werkzeug.security import check_password_hash, generate_password_hash

from .errors import DomainError
from .models import AuthSession, LoginAttempt, Status, User, utcnow


DUMMY_HASH = generate_password_hash(secrets.token_urlsafe(32))


def hash_token(token):
    return hashlib.sha256(token.encode()).hexdigest()


def can_authenticate(user, now=None):
    now = now or utcnow()
    return user.status == Status.ACTIVE or (
        user.status == Status.OFFBOARDING_INITIATED
        and user.departure_date is not None
        and user.departure_date > now
    )


def authenticated(func):
    @wraps(func)
    def wrapper(*args, **kwargs):
        header = request.headers.get("Authorization", "")
        scheme, _, token = header.partition(" ")
        if scheme.lower() != "bearer" or not token or len(token) > 256:
            raise DomainError("Bearer authentication required", 401, "unauthorized")
        session = g.db.get(AuthSession, hash_token(token))
        if session is None or session.expires_at <= utcnow():
            raise DomainError("Invalid or expired session", 401, "unauthorized")
        user = g.db.get(User, session.user_id)
        if not user or not can_authenticate(user):
            raise DomainError("Account is not active", 403, "inactive_account")
        g.actor = user
        g.auth_session = session
        return func(*args, **kwargs)
    return wrapper


def login(email, password):
    email = str(email).lower()
    address = (request.remote_addr or "unknown")[:100]
    now = utcnow()
    cutoff = now - timedelta(minutes=15)
    g.db.execute(delete(LoginAttempt).where(LoginAttempt.timestamp < cutoff))
    g.db.execute(delete(AuthSession).where(AuthSession.expires_at <= now))
    count = g.db.scalar(select(func.count()).select_from(LoginAttempt).where(
        or_(LoginAttempt.email == email, LoginAttempt.address == address),
        LoginAttempt.timestamp >= cutoff,
    ))
    if count >= 10:
        raise DomainError("Too many login attempts; retry in 15 minutes", 429, "rate_limited")
    # Persist attempts before checking the password, including failed attempts.
    g.db.add(LoginAttempt(email=email, address=address, timestamp=now))
    g.db.commit()
    user = g.db.scalar(select(User).where(User.email == email))
    valid = check_password_hash(user.password_hash if user and user.password_hash else DUMMY_HASH, password)
    if not user or not valid or not can_authenticate(user, now):
        raise DomainError("Invalid credentials or inactive account", 401, "unauthorized")
    token = secrets.token_urlsafe(48)
    expires = now + timedelta(hours=8)
    g.db.add(AuthSession(token_hash=hash_token(token), user_id=user.id, expires_at=expires))
    g.db.commit()
    return {"access_token": token, "token_type": "Bearer", "expires_at": expires.isoformat(), "user_id": user.id}
