"""Transactional workflow operations; the caller owns commit/rollback."""
from datetime import timedelta, timezone
from uuid import uuid4
from zoneinfo import ZoneInfo

from sqlalchemy import delete, select

from .errors import DomainError
from .models import AuditLog, AuthSession, Notification, NotificationType as NT, Role, Status as S, User, utcnow
from .schemas import Comment, EmployeeData, HardwareCheck, Offboarding


class WorkflowEngine:
    def __init__(self, session, clock=utcnow):
        self.db = session
        self.clock = clock

    def user(self, user_id):
        user = self.db.get(User, user_id)
        if user is None:
            raise DomainError("User not found", 404, "not_found")
        return user

    def actor(self, actor_id, roles):
        actor = self.user(actor_id)
        if actor.status != S.ACTIVE or actor.role not in roles:
            raise DomainError("This action is not permitted", 403, "forbidden")
        return actor

    def target(self, user_id, states):
        user = self.user(user_id)
        if user.role != Role.EMPLOYEE:
            raise DomainError("Workflow targets must be employees")
        if user.status not in states:
            raise DomainError(f"Action is not allowed in state {user.status.value}", 400, "invalid_transition")
        return user

    def staff(self, role):
        return list(self.db.scalars(select(User).where(User.role == role, User.status == S.ACTIVE)))

    def manager(self, user):
        manager = self.user(user.manager_id) if user.manager_id else None
        if not manager or manager.role != Role.MANAGER or manager.status != S.ACTIVE:
            raise DomainError("An active assigned manager is required")
        return manager

    def record(self, user, actor, action, new_status=None, comment=None):
        old = user.status
        if new_status is not None:
            user.status = new_status
        user.updated_at = self.clock()
        self.db.add(AuditLog(
            target_user_id=user.id, actor_id=actor.id if actor else None,
            actor_role=actor.role.value if actor else "SYSTEM", action=action,
            previous_status=old.value if old else None, new_status=user.status.value,
            comment=comment, timestamp=self.clock(),
        ))

    @staticmethod
    def local_date(value, recipient):
        if value is None:
            return "—"
        return value.astimezone(ZoneInfo(recipient.timezone)).strftime("%Y-%m-%d %H:%M %Z (%z)")

    def notify(self, user, recipients, kind, event, reason=None):
        for recipient in {r.id: r for r in recipients}.values():
            name = user.full_name
            start = self.local_date(user.start_date, recipient)
            end = self.local_date(user.mailbox_end_date, recipient)
            departure = self.local_date(user.departure_date, recipient)
            ref = user.investment_ticket_ref
            texts = {
                "requested": (
                    ("Vérification du matériel", f"Vérifiez le matériel pour {name}. Arrivée : {start}."),
                    ("Hardware check required", f"Check hardware for {name}. Start: {start}.")),
                "hold": (
                    ("Arrivée en attente", f"Matériel indisponible pour {name}. Demande d’investissement : {ref}."),
                    ("Onboarding on hold", f"Hardware unavailable for {name}. Investment request: {ref}.")),
                "ready": (
                    ("Compte prêt à activer", f"Le matériel de {name} est disponible. Activez le compte."),
                    ("Account ready for activation", f"Hardware for {name} is available. Activate the account.")),
                "active": (
                    ("Récapitulatif d’activation", f"Collaborateur : {name}\nIdentifiant : {user.email}\nRôle applicatif : EMPLOYEE\nAccès : compte Parcours activé ; les autres accès ne sont pas attribués par ce workflow.\nMatériel : disponible\nArrivée : {start}\nProchaines étapes : l’IT remet les identifiants séparément ; le collaborateur vérifie son accès et contacte son manager ou l’IT en cas de difficulté."),
                    ("Account activation summary", f"Employee: {name}\nIdentifier: {user.email}\nApplication role: EMPLOYEE\nAccess: Parcours account activated; other access is not granted by this workflow.\nEquipment: available\nStart: {start}\nNext steps: IT delivers credentials separately; the employee verifies access and contacts their manager or IT for help.")),
                "rejected": (
                    ("Demande refusée", f"La demande de compte de {name} a été refusée. Motif : {reason}"),
                    ("Request rejected", f"The account request for {name} was rejected. Reason: {reason}")),
                "offboard_scheduled": (
                    ("Départ planifié", f"Le départ de {name} est prévu le {departure}. L’accès restera actif jusque-là. Fin de conservation prévue : {end}."),
                    ("Offboarding scheduled", f"{name}'s departure is scheduled for {departure}. Access remains active until then. Retention ends: {end}.")),
                "offboard": (
                    ("Suivi de messagerie", f"Accès révoqué pour {name}. Suivi confié au manager. Fin de conservation : {end}."),
                    ("Mailbox monitoring", f"Access revoked for {name}. Monitoring assigned to the manager. Retention ends: {end}.")),
                "reminder": (
                    ("Clôture à confirmer", f"Confirmez la clôture pour {name}. Échéance : {end}. Les validations IT et manager sont nécessaires."),
                    ("Closure confirmation required", f"Confirm closure for {name}. Deadline: {end}. Both IT and manager confirmations are required.")),
                "closed": (
                    ("Dossier clôturé", f"Le dossier de {name} est clôturé. L’archivage local de la messagerie est enregistré."),
                    ("Case closed", f"The case for {name} is closed. Local mailbox archival has been recorded.")),
            }
            title, message = texts[event][0 if recipient.preferred_language == "FR" else 1]
            self.db.add(Notification(recipient_id=recipient.id, target_user_id=user.id,
                                     title=title, message=message, type=kind, created_at=self.clock()))

    def create_onboarding_request(self, hr_actor_id, employee_data):
        actor = self.actor(hr_actor_id, {Role.HR})
        data = EmployeeData.model_validate(employee_data).model_dump()
        manager = self.user(data["manager_id"])
        if manager.role != Role.MANAGER or manager.status != S.ACTIVE:
            raise DomainError("manager_id must identify an active manager")
        if self.db.scalar(select(User.id).where(User.email == data["email"])):
            raise DomainError("Email already exists", 400, "duplicate_email")
        user = User(**data, role=Role.EMPLOYEE, status=S.REQUESTED)
        self.db.add(user)
        self.db.flush()
        self.record(user, actor, "ONBOARDING_REQUESTED", S.PENDING_IT_CHECK)
        self.notify(user, self.staff(Role.IT), NT.ACTION_REQUIRED, "requested")
        self.db.flush()
        return user

    def process_it_hardware_check(self, it_actor_id, user_id, is_available, comment=""):
        actor = self.actor(it_actor_id, {Role.IT})
        payload = HardwareCheck(is_available=is_available, comment=comment)
        user = self.target(user_id, {S.PENDING_IT_CHECK})
        user.hardware_available = payload.is_available
        if not payload.is_available:
            if len(payload.comment.strip()) < 3:
                raise DomainError("A reason is required to place onboarding on hold")
            user.investment_ticket_ref = f"CAPEX-{self.clock().year}-{uuid4().hex[:12].upper()}"
            self.record(user, actor, "HARDWARE_CHECK_FAILED", S.ON_HOLD_HARDWARE, payload.comment)
            self.notify(user, self.staff(Role.HR) + [self.manager(user)], NT.ACTION_REQUIRED, "hold")
        else:
            self.record(user, actor, "HARDWARE_CHECK_PASSED", S.ACCOUNT_PROVISIONED, payload.comment)
            self.notify(user, self.staff(Role.IT) + self.staff(Role.HR) + [self.manager(user)], NT.ACTION_REQUIRED, "ready")
        self.db.flush()
        return user

    def reject_onboarding(self, it_actor_id, user_id, reason):
        actor = self.actor(it_actor_id, {Role.IT})
        comment = reason.strip()
        if len(comment) < 3:
            raise DomainError("A reason is required to reject onboarding")
        user = self.target(user_id, {S.PENDING_IT_CHECK, S.ON_HOLD_HARDWARE, S.ACCOUNT_PROVISIONED})
        manager = self.manager(user)
        self.record(user, actor, "ONBOARDING_REJECTED", S.REJECTED, comment)
        self.notify(user, self.staff(Role.HR) + [manager], NT.ACTION_REQUIRED, "rejected", comment)
        self.db.flush()
        return user

    def resolve_hardware_hold(self, it_actor_id, user_id, comment=""):
        actor = self.actor(it_actor_id, {Role.IT})
        payload = Comment(comment=comment)
        user = self.target(user_id, {S.ON_HOLD_HARDWARE})
        user.hardware_available = True
        self.record(user, actor, "CAPEX_APPROVED", S.ACCOUNT_PROVISIONED, payload.comment)
        self.notify(user, self.staff(Role.IT), NT.ACTION_REQUIRED, "ready")
        self.db.flush()
        return user

    def finalize_account_and_notify_manager(self, it_actor_id, user_id):
        actor = self.actor(it_actor_id, {Role.IT})
        user = self.target(user_id, {S.ACCOUNT_PROVISIONED})
        manager = self.manager(user)
        if user.hardware_available is not True:
            raise DomainError("Hardware must be available before activation")
        self.record(user, actor, "ACCOUNT_ACTIVATED", S.ACTIVE)
        self.notify(user, self.staff(Role.HR) + self.staff(Role.IT) + [manager, user], NT.SUMMARY, "active")
        self.db.flush()
        return user

    def initiate_offboarding(self, hr_actor_id, user_id, payload):
        actor = self.actor(hr_actor_id, {Role.HR})
        data = payload if isinstance(payload, Offboarding) else Offboarding.model_validate(payload)
        user = self.target(user_id, {S.ACTIVE})
        manager = self.manager(user)
        if user.start_date and data.departure_date < user.start_date:
            raise DomainError("Departure must not precede start_date")
        user.departure_date = data.departure_date.astimezone(timezone.utc)
        user.mailbox_retention_days = data.retention_days
        try:
            user.mailbox_end_date = user.departure_date + timedelta(days=data.retention_days)
        except OverflowError:
            raise DomainError("Mailbox end date exceeds the supported date range") from None
        user.it_closure_confirmed = False
        user.manager_closure_confirmed = False
        retention_note = (
            f"Plan: {data.retention_plan}; durée: {data.retention_days} jours; "
            f"base légale RGPD: {data.retention_legal_basis}; "
            f"finalité: {data.retention_purpose}"
        )
        self.record(user, actor, "OFFBOARDING_SCHEDULED", S.OFFBOARDING_INITIATED, retention_note)
        self.notify(user, self.staff(Role.IT) + self.staff(Role.HR) + [manager], NT.ACTION_REQUIRED, "offboard_scheduled")
        self.db.flush()
        return user

    def process_scheduled_offboardings(self, user_id=None, actor_id=None):
        actor = self.actor(actor_id, {Role.IT, Role.HR}) if actor_id is not None else None
        if user_id is not None and actor is None:
            raise DomainError("Forced departure processing requires an authenticated operator", 403, "forbidden")
        query = select(User).where(User.role == Role.EMPLOYEE, User.status == S.OFFBOARDING_INITIATED)
        if user_id is not None:
            query = query.where(User.id == user_id)
        else:
            query = query.where(User.departure_date <= self.clock())
        users = list(self.db.scalars(query.order_by(User.id)))
        for user in users:
            manager = self.manager(user)
            self.record(user, actor, "OFFBOARDING_STARTED", S.MAILBOX_MONITORING,
                        "Manual demo trigger" if user_id is not None else None)
            self.db.execute(delete(AuthSession).where(AuthSession.user_id == user.id))
            self.notify(user, self.staff(Role.IT) + self.staff(Role.HR) + [manager], NT.ACTION_REQUIRED, "offboard")
        self.db.flush()
        return users

    def trigger_closure_reminders(self, user_id=None, actor_id=None):
        actor = self.actor(actor_id, {Role.IT, Role.HR}) if actor_id is not None else None
        if user_id is not None:
            if actor is None:
                raise DomainError("Forced reminders require an authenticated operator", 403, "forbidden")
            user = self.user(user_id)
            if user.status == S.REMINDER_SENT:
                return []
            users = [self.target(user_id, {S.MAILBOX_MONITORING})]
        else:
            users = list(self.db.scalars(select(User).where(
                User.role == Role.EMPLOYEE, User.status == S.MAILBOX_MONITORING,
                User.mailbox_end_date <= self.clock() + timedelta(days=3),
            ).order_by(User.id)))
        for user in users:
            self.record(user, actor, "CLOSURE_REMINDER_TRIGGERED", S.REMINDER_SENT,
                        "Manual demo trigger" if user_id is not None else None)
            self.notify(user, self.staff(Role.IT) + [self.manager(user)], NT.WARNING_CLOSURE, "reminder")
        self.db.flush()
        return users

    def confirm_closure(self, actor_id, user_id):
        actor = self.actor(actor_id, {Role.IT, Role.MANAGER})
        user = self.user(user_id)
        if actor.role == Role.MANAGER and user.manager_id != actor.id:
            raise DomainError("Only the assigned manager may confirm closure", 403, "forbidden")
        user = self.target(user_id, {S.REMINDER_SENT, S.CLOSED})
        if user.status == S.CLOSED:
            return user
        field = "it_closure_confirmed" if actor.role == Role.IT else "manager_closure_confirmed"
        if getattr(user, field):
            return user
        setattr(user, field, True)
        self.record(user, actor, f"{actor.role.value}_CLOSURE_CONFIRMED")
        if user.it_closure_confirmed and user.manager_closure_confirmed:
            user.mailbox_archived_at = self.clock()
            self.record(user, actor, "ACCOUNT_CLOSED", S.CLOSED)
            self.notify(user, self.staff(Role.IT) + [self.manager(user)], NT.SUMMARY, "closed")
        self.db.flush()
        return user
