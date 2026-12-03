"""Seed fictional users once, only on an empty demo database."""
import json
import os
import secrets
from datetime import timedelta
from pathlib import Path

from sqlalchemy import select
from werkzeug.security import generate_password_hash

from .models import AuditLog, Role, Status, User, utcnow
from .schemas import Offboarding
from .workflow_engine import WorkflowEngine


def seed_database(app):
    with app.extensions["db_session"]() as db:
        if db.scalar(select(User.id).limit(1)) is not None:
            return False
        password = app.config.get("DEMO_PASSWORD") or secrets.token_urlsafe(24)
        password_hash = generate_password_hash(password)
        now = utcnow()
        staff_data = [
            ("Camille RH", "hr@example.com", Role.HR, "France", "Europe/Paris", "FR"),
            ("Alex IT", "it@example.com", Role.IT, "France", "Europe/Paris", "FR"),
            ("Morgan Berlin", "manager.de@example.com", Role.MANAGER, "Germany", "Europe/Berlin", "EN"),
            ("Taylor New York", "manager.us@example.com", Role.MANAGER, "USA", "America/New_York", "EN"),
        ]
        staff = []
        for name, email, role, country, zone, language in staff_data:
            user = User(full_name=name, email=email, role=role, country=country, timezone=zone,
                        preferred_language=language, status=Status.ACTIVE, password_hash=password_hash)
            db.add(user)
            staff.append(user)
        db.flush()
        hr, it, german, american = staff
        for user in staff:
            db.add(AuditLog(target_user_id=user.id, actor_role="SYSTEM", action="DEMO_USER_CREATED",
                            previous_status=None, new_status=Status.ACTIVE.value))
        workflow = WorkflowEngine(db)
        employees = []
        for index, manager in enumerate([german, american, german, american], start=1):
            user = workflow.create_onboarding_request(hr.id, {
                "full_name": f"Demo Employee {index}", "email": f"employee{index}@example.com",
                "department": "Engineering", "country": "France", "timezone": "Europe/Paris",
                "preferred_language": "FR", "manager_id": manager.id,
                "start_date": now - timedelta(days=60) if index >= 3 else now + timedelta(days=7),
            })
            user.password_hash = password_hash
            if index == 2:
                workflow.process_it_hardware_check(it.id, user.id, False, "Demo: awaiting laptop investment")
            if index >= 3:
                workflow.process_it_hardware_check(it.id, user.id, True)
                workflow.finalize_account_and_notify_manager(it.id, user.id)
            if index == 4:
                workflow.initiate_offboarding(hr.id, user.id, Offboarding(
                    departure_date=now - timedelta(days=28), retention_plan="STANDARD", retention_days=30,
                    retention_legal_basis="6(1)(f)",
                    retention_purpose="Clôture administrative et continuité opérationnelle de démonstration",
                ))
                workflow.process_scheduled_offboardings(user.id, hr.id)
            employees.append(user)
            db.add(AuditLog(target_user_id=user.id, actor_role='SYSTEM', action='DEMO_USER_CREATED',
                            new_status=user.status.value, comment='Fictional employee fixture'))
        # An exclusive file prevents accidentally replacing existing credentials.
        path = Path(app.instance_path) / "demo-credentials.json"
        content = {"purpose": "Local demo only; keep this file private", "password": password,
                   "users": [{"id": u.id, "email": u.email, "role": u.role.value, "status": u.status.value}
                             for u in staff + employees]}
        if not app.config.get("TESTING"):
            fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            with os.fdopen(fd, "w", encoding="utf-8") as output:
                json.dump(content, output, ensure_ascii=False, indent=2)
            app.logger.warning("Demo credentials saved locally: %s", path)
        db.commit()
        return True
