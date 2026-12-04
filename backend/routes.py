from datetime import datetime, timedelta
from enum import Enum

from flask import Blueprint, current_app, g, jsonify, request
from sqlalchemy import select

import secrets
from .auth import authenticated, hash_token, login
from .errors import DomainError
from .models import AuditLog, AuthSession, Notification, OnboardingStep, Role, Status, User, utcnow
from .schemas import ChecklistUpdate, Comment, DemoActor, EmployeeData, HardwareCheck, Login, Offboarding, Pagination, Payload, Rejection
from .workflow_engine import WorkflowEngine


api = Blueprint("api", __name__, url_prefix="/api")


def serialize(row):
    result = {}
    for column in row.__table__.columns:
        if column.name in {"password_hash", "token_hash"}:
            continue
        value = getattr(row, column.name)
        result[column.name] = value.isoformat() if isinstance(value, datetime) else value.value if isinstance(value, Enum) else value
    return result


def body(schema):
    if not request.data:
        return schema.model_validate({})
    if not request.is_json:
        raise DomainError("Content-Type must be application/json")
    return schema.model_validate(request.get_json())


def engine():
    return WorkflowEngine(g.db)


def visible(user):
    actor = g.actor
    if actor.role in {Role.HR, Role.IT} or actor.id == user.id:
        return
    if actor.role == Role.MANAGER and user.manager_id == actor.id:
        return
    raise DomainError("Access to this user is not permitted", 403, "forbidden")


def pending_actions(user):
    actions = {
        Status.PENDING_IT_CHECK: [(Role.IT, "hardware-check"), (Role.IT, "reject")],
        Status.ON_HOLD_HARDWARE: [(Role.IT, "resolve-hardware"), (Role.IT, "reject")],
        Status.ACCOUNT_PROVISIONED: [(Role.IT, "activate"), (Role.IT, "reject")],
        Status.ACTIVE: [(Role.HR, "offboard")],
    }.get(user.status, []) if user.role == Role.EMPLOYEE else []
    if user.status == Status.REMINDER_SENT:
        if not user.it_closure_confirmed:
            actions.append((Role.IT, "confirm-closure"))
        if not user.manager_closure_confirmed:
            actions.append((Role.MANAGER, "confirm-closure"))
    return [{"role": role.value, "action": action,
             "assigned_user_id": user.manager_id if role == Role.MANAGER else None,
             "can_execute": g.actor.role == role and (role != Role.MANAGER or g.actor.id == user.manager_id)}
            for role, action in actions]


def save(user, status=200):
    g.db.commit()
    return jsonify(serialize(user)), status


@api.get("/health")
def health():
    g.db.execute(select(1))
    return {"status": "ok", "mailbox_backend": "local"}


@api.get("/config")
def frontend_config():
    return {"demo_mode": current_app.config["DEMO_MODE"], "mailbox_backend": "local"}


DEMO_EMAILS = {'hr@example.com', 'it@example.com', 'manager.de@example.com',
               'manager.us@example.com', 'employee3@example.com'}


def seeded_demo_user(user):
    if not user or user.email not in DEMO_EMAILS:
        return False
    if g.db.scalar(select(AuditLog.id).where(
            AuditLog.target_user_id == user.id, AuditLog.action == 'DEMO_USER_CREATED')):
        return True
    if user.email != 'employee3@example.com' or user.role != Role.EMPLOYEE:
        return False
    hr = g.db.scalar(select(User).where(User.email == 'hr@example.com', User.role == Role.HR))
    return bool(hr and g.db.scalar(select(AuditLog.id).where(
        AuditLog.target_user_id == hr.id, AuditLog.action == 'DEMO_USER_CREATED'))
        and g.db.scalar(select(AuditLog.id).where(AuditLog.target_user_id == user.id,
            AuditLog.action == 'ONBOARDING_REQUESTED', AuditLog.actor_id == hr.id)))


@api.get("/demo/actors")
@authenticated
def demo_actors():
    if not current_app.config['DEMO_MODE'] or not seeded_demo_user(g.actor):
        return jsonify([])
    return jsonify([serialize(user) for user in g.db.scalars(
        select(User).where(User.email.in_(DEMO_EMAILS), User.status == Status.ACTIVE).order_by(User.id)
    ) if seeded_demo_user(user)])


@api.post("/auth/login")
def login_route():
    data = body(Login)
    return login(data.email, data.password)


@api.post("/auth/logout")
@authenticated
def logout():
    body(Payload)
    g.db.delete(g.auth_session)
    g.db.commit()
    return {"message": "Logged out"}


@api.get("/auth/me")
@authenticated
def me():
    return serialize(g.actor)


@api.post("/auth/refresh")
@authenticated
def refresh_session():
    body(Payload)
    g.auth_session.expires_at = utcnow() + timedelta(hours=8)
    g.db.commit()
    return {"expires_at": g.auth_session.expires_at.isoformat()}


@api.post("/demo/switch-actor")
@authenticated
def switch_demo_actor():
    if not current_app.config['DEMO_MODE']:
        raise DomainError('Demo endpoint is disabled', 403, 'demo_disabled')
    choices = {'hr@example.com', 'it@example.com', 'manager.de@example.com',
               'manager.us@example.com', 'employee3@example.com'}
    data = body(DemoActor)
    email = str(data.email).lower()
    source_is_demo = seeded_demo_user(g.actor)
    target = g.db.scalar(select(User).where(User.email == email))
    target_is_demo = seeded_demo_user(target)
    if g.actor.email not in choices or not source_is_demo or email not in choices or not target_is_demo:
        raise DomainError('Only seeded demo accounts may switch actors', 403, 'forbidden')
    if target.status != Status.ACTIVE:
        raise DomainError('Demo account is not active', 403, 'inactive_account')
    token = secrets.token_urlsafe(48)
    expires = utcnow() + timedelta(hours=8)
    g.db.add(AuthSession(token_hash=hash_token(token), user_id=target.id, expires_at=expires))
    g.db.add(AuditLog(target_user_id=target.id, actor_id=g.actor.id, actor_role=g.actor.role.value,
                    action='DEMO_ACTOR_SWITCHED', previous_status=target.status.value,
                    new_status=target.status.value, comment='Explicit jury demo actor switch'))
    g.db.commit()
    return {'access_token': token, 'token_type': 'Bearer', 'expires_at': expires.isoformat(),
            'user': serialize(target)}


@api.get("/users")
@authenticated
def users():
    allowed = {"role", "status", "manager_id", "limit", "offset"}
    if set(request.args) - allowed:
        raise DomainError("Unknown query parameter")
    page = Pagination.model_validate({k: request.args[k] for k in ("limit", "offset") if k in request.args})
    query = select(User)
    if g.actor.role == Role.MANAGER:
        query = query.where((User.manager_id == g.actor.id) | (User.id == g.actor.id))
    elif g.actor.role == Role.EMPLOYEE:
        query = query.where(User.id == g.actor.id)
    try:
        if "role" in request.args:
            query = query.where(User.role == Role(request.args["role"]))
        if "status" in request.args:
            query = query.where(User.status == Status(request.args["status"]))
        if "manager_id" in request.args:
            manager_id = int(request.args["manager_id"])
            if manager_id <= 0:
                raise ValueError()
            query = query.where(User.manager_id == manager_id)
    except ValueError:
        raise DomainError("Invalid role, status or manager_id filter") from None
    return jsonify([{**serialize(u), "pending_actions": pending_actions(u)}
                    for u in g.db.scalars(query.order_by(User.id).limit(page.limit).offset(page.offset))])


@api.get("/users/<int:user_id>/timeline")
@authenticated
def timeline(user_id):
    user = engine().user(user_id)
    visible(user)
    history = g.db.scalars(select(AuditLog).where(AuditLog.target_user_id == user.id).order_by(AuditLog.timestamp, AuditLog.id))
    return {"user": serialize(user), "audit_logs": [serialize(a) for a in history], "pending_actions": pending_actions(user)}


@api.post("/workflow/onboard")
@authenticated
def onboard():
    return save(engine().create_onboarding_request(g.actor.id, body(EmployeeData).model_dump()), 201)


@api.post("/workflow/<int:user_id>/hardware-check")
@authenticated
def hardware(user_id):
    data = body(HardwareCheck)
    return save(engine().process_it_hardware_check(g.actor.id, user_id, data.is_available, data.comment))


@api.post("/workflow/<int:user_id>/resolve-hardware")
@authenticated
def resolve(user_id):
    return save(engine().resolve_hardware_hold(g.actor.id, user_id, body(Comment).comment))


@api.post("/workflow/<int:user_id>/reject")
@authenticated
def reject(user_id):
    data = body(Rejection)
    return save(engine().reject_onboarding(g.actor.id, user_id, data.reason))


@api.post("/workflow/<int:user_id>/activate")
@authenticated
def activate(user_id):
    body(Payload)
    return save(engine().finalize_account_and_notify_manager(g.actor.id, user_id))


@api.post("/workflow/<int:user_id>/offboard")
@authenticated
def offboard(user_id):
    data = body(Offboarding)
    return save(engine().initiate_offboarding(g.actor.id, user_id, data))


@api.post("/workflow/<int:user_id>/simulate-departure")
@authenticated
def simulate_departure(user_id):
    if not current_app.config["DEMO_MODE"]:
        raise DomainError("Demo endpoint is disabled", 403, "demo_disabled")
    body(Payload)
    workflow = engine()
    changed = workflow.process_scheduled_offboardings(user_id, g.actor.id)
    g.db.commit()
    return {"triggered": bool(changed), "user": serialize(workflow.user(user_id))}


@api.post("/workflow/<int:user_id>/simulate-reminder")
@authenticated
def simulate(user_id):
    if not current_app.config["DEMO_MODE"]:
        raise DomainError("Demo endpoint is disabled", 403, "demo_disabled")
    body(Payload)
    workflow = engine()
    changed = workflow.trigger_closure_reminders(user_id, g.actor.id)
    g.db.commit()
    return {"triggered": bool(changed), "user": serialize(workflow.user(user_id))}


@api.post("/workflow/<int:user_id>/confirm-closure")
@authenticated
def confirm(user_id):
    body(Payload)
    return save(engine().confirm_closure(g.actor.id, user_id))


@api.get("/notifications/<int:user_id>")
@authenticated
def inbox(user_id):
    if g.actor.id != user_id:
        raise DomainError("Only the recipient may read notifications", 403, "forbidden")
    if set(request.args) - {"limit", "offset", "unread"}:
        raise DomainError("Unknown query parameter")
    page = Pagination.model_validate({k: request.args[k] for k in ("limit", "offset") if k in request.args})
    query = select(Notification).where(Notification.recipient_id == user_id)
    if "unread" in request.args:
        if request.args["unread"] not in {"true", "false"}:
            raise DomainError("unread must be true or false")
        if request.args["unread"] == "true":
            query = query.where(Notification.is_read.is_(False))
    return jsonify([serialize(n) for n in g.db.scalars(query.order_by(Notification.id.desc()).limit(page.limit).offset(page.offset))])


@api.patch("/notifications/<int:notif_id>/read")
@authenticated
def read_notification(notif_id):
    body(Payload)
    notification = g.db.get(Notification, notif_id)
    if notification is None:
        raise DomainError("Notification not found", 404, "not_found")
    if notification.recipient_id != g.actor.id:
        raise DomainError("Only the recipient may update this notification", 403, "forbidden")
    notification.is_read = True
    return save(notification)


CHECKLIST_KEYS = ('identity', 'credentials', 'access', 'support')


@api.get('/users/<int:user_id>/checklist')
@authenticated
def checklist(user_id):
    user = engine().user(user_id)
    visible(user)
    completed = {step.key: step.completed for step in g.db.scalars(
        select(OnboardingStep).where(OnboardingStep.user_id == user_id))}
    return jsonify([{"key": key, "completed": completed.get(key, False)} for key in CHECKLIST_KEYS])


@api.patch('/users/<int:user_id>/checklist/<key>')
@authenticated
def update_checklist(user_id, key):
    user = engine().user(user_id)
    if g.actor.id != user_id or user.role != Role.EMPLOYEE or user.status != Status.ACTIVE:
        raise DomainError('Only the active employee may update their checklist', 403, 'forbidden')
    if key not in CHECKLIST_KEYS:
        raise DomainError('Checklist step not found', 404, 'not_found')
    data = body(ChecklistUpdate)
    step = g.db.get(OnboardingStep, (user_id, key))
    if step is None:
        step = OnboardingStep(user_id=user_id, key=key, completed=False)
        g.db.add(step)
    if step.completed != data.completed:
        step.completed = data.completed
        step.updated_at = utcnow()
        engine().record(user, g.actor, 'ONBOARDING_STEP_UPDATED', comment=f'{key}: {data.completed}')
    g.db.commit()
    return {"key": key, "completed": step.completed}
