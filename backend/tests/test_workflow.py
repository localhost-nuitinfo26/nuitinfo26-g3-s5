import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

from flask import Flask
from sqlalchemy import func, select, text
from sqlalchemy.orm.exc import StaleDataError
from sqlalchemy.exc import IntegrityError

from backend.app import create_app
from backend.database import init_database
from backend.models import AuditLog, AuthSession, Notification, NotificationType, Status, User, utcnow
from backend.seed import seed_database
from backend.workflow_engine import WorkflowEngine


class WorkflowTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.password = "Test-only-password-123!"

    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.app = create_app({"TESTING": True, "DEMO_MODE": True, "SEED_DEMO": True,
                               "DEMO_PASSWORD": self.password,
                               "DATABASE_URL": "sqlite:///" + (Path(self.temp.name) / "test.db").as_posix()})
        self.client = self.app.test_client()
        self.sessions = self.app.extensions["db_session"]
        self.tokens = {}

    def tearDown(self):
        self.app.extensions["db_engine"].dispose()
        self.temp.cleanup()

    def headers(self, email):
        if email not in self.tokens:
            response = self.client.post("/api/auth/login", json={"email": email, "password": self.password})
            self.assertEqual(response.status_code, 200, response.json)
            self.tokens[email] = response.json["access_token"]
        return {"Authorization": "Bearer " + self.tokens[email]}

    def post(self, path, email="it@example.com", data=None):
        return self.client.post("/api" + path, json=data or {}, headers=self.headers(email))

    def test_postgresql_urls_use_psycopg_driver(self):
        for url in (
            "postgresql://demo:password@localhost/parcours",
            "postgres://demo:password@localhost/parcours",
            "postgresql+psycopg://demo:password@localhost/parcours",
        ):
            with self.subTest(scheme=url.split(":", 1)[0]):
                app = Flask(__name__)
                app.config.update(DATABASE_URL=url, AUTO_CREATE_SCHEMA=False)
                init_database(app)
                engine = app.extensions["db_engine"]
                try:
                    self.assertEqual(engine.dialect.name, "postgresql")
                    self.assertEqual(engine.dialect.driver, "psycopg")
                finally:
                    engine.dispose()

    def employee(self, **overrides):
        data = {"full_name": "New Employee", "email": "new@example.com", "manager_id": 4,
                "timezone": "Europe/Paris", "preferred_language": "FR",
                "start_date": "2026-01-01T09:00:00+01:00"}
        data.update(overrides)
        return data

    def offboarding(self, departure_date=None, **overrides):
        data = {"departure_date": departure_date or utcnow().isoformat(),
                "retention_plan": "STANDARD", "retention_days": 30,
                "retention_legal_basis": "6(1)(f)",
                "retention_purpose": "Continuité opérationnelle et clôture administrative"}
        data.update(overrides)
        return data

    def test_seed_is_idempotent_and_matches_spec(self):
        self.assertFalse(seed_database(self.app))
        with self.sessions() as db:
            self.assertEqual(db.scalar(select(func.count()).select_from(User)), 8)
            self.assertEqual([db.get(User, i).status for i in range(5, 9)],
                             [Status.PENDING_IT_CHECK, Status.ON_HOLD_HARDWARE, Status.ACTIVE, Status.MAILBOX_MONITORING])
            self.assertEqual(db.scalar(text("PRAGMA foreign_keys")), 1)

    def test_complete_lifecycle_and_localization(self):
        response = self.post("/workflow/onboard", "hr@example.com", self.employee())
        self.assertEqual(response.status_code, 201, response.json)
        user_id = response.json["id"]
        path = f"/workflow/{user_id}"
        response = self.post(path + "/hardware-check", data={"is_available": False, "comment": "Laptop missing"})
        self.assertEqual(response.status_code, 200, response.json)
        self.assertEqual(response.json["status"], "ON_HOLD_HARDWARE")
        self.assertTrue(response.json["investment_ticket_ref"].startswith("CAPEX-"))
        self.assertEqual(self.post(path + "/activate").status_code, 400)
        self.assertEqual(self.post(path + "/resolve-hardware", data={"comment": "Delivered"}).status_code, 200)
        response = self.post(path + "/activate")
        self.assertEqual(response.json["status"], "ACTIVE")
        with self.sessions() as db:
            summary = db.scalar(select(Notification).where(Notification.target_user_id == user_id,
                                                           Notification.recipient_id == 4,
                                                           Notification.type == NotificationType.SUMMARY))
            self.assertEqual(summary.recipient_id, 4)
            self.assertIn("03:00 EST (-0500)", summary.message)
            self.assertIn("new@example.com", summary.message)
            self.assertIn("EMPLOYEE", summary.message)
            self.assertIn("Next steps", summary.message)
            self.assertNotIn(self.password, summary.message)
        response = self.post(path + "/offboard", "hr@example.com", self.offboarding("2026-12-04T10:00:00Z"))
        self.assertEqual(response.status_code, 200, response.json)
        self.assertEqual(response.json["status"], "OFFBOARDING_INITIATED")
        self.assertEqual(response.json["mailbox_end_date"], "2027-01-03T10:00:00+00:00")
        self.assertTrue(self.post(path + "/simulate-departure").json["triggered"])
        self.assertEqual(self.post(path + "/confirm-closure").status_code, 400)
        response = self.post(path + "/simulate-reminder")
        self.assertTrue(response.json["triggered"])
        self.assertFalse(self.post(path + "/simulate-reminder").json["triggered"])
        self.assertEqual(self.post(path + "/confirm-closure", "manager.de@example.com").status_code, 403)
        first = self.post(path + "/confirm-closure")
        self.assertEqual(first.json["status"], "REMINDER_SENT")
        self.assertTrue(first.json["it_closure_confirmed"])
        final = self.post(path + "/confirm-closure", "manager.us@example.com")
        self.assertEqual(final.json["status"], "CLOSED")
        self.assertIsNotNone(final.json["mailbox_archived_at"])
        self.assertEqual(self.post(path + "/confirm-closure").status_code, 200)
        timeline = self.client.get(f"/api/users/{user_id}/timeline", headers=self.headers("hr@example.com")).json
        self.assertEqual(timeline["pending_actions"], [])
        self.assertEqual([log["action"] for log in timeline["audit_logs"]], [
            "ONBOARDING_REQUESTED", "HARDWARE_CHECK_FAILED", "CAPEX_APPROVED", "ACCOUNT_ACTIVATED",
            "OFFBOARDING_SCHEDULED", "OFFBOARDING_STARTED", "CLOSURE_REMINDER_TRIGGERED", "IT_CLOSURE_CONFIRMED",
            "MANAGER_CLOSURE_CONFIRMED", "ACCOUNT_CLOSED"])
        with self.sessions() as db:
            notices = list(db.scalars(select(Notification).where(Notification.target_user_id == user_id,
                                      Notification.type == NotificationType.WARNING_CLOSURE)))
            self.assertEqual({n.recipient_id for n in notices}, {2, 4})
            self.assertIn("11:00 CET (+0100)", next(n.message for n in notices if n.recipient_id == 2))
            self.assertIn("05:00 EST (-0500)", next(n.message for n in notices if n.recipient_id == 4))

    def test_permissions_filters_and_actor_spoofing(self):
        self.assertEqual(self.client.get("/api/users").status_code, 401)
        self.assertEqual(self.post("/workflow/onboard", "it@example.com", self.employee()).status_code, 403)
        self.assertEqual(self.post("/workflow/5/hardware-check", "hr@example.com", {"is_available": True}).status_code, 403)
        self.assertEqual(self.post("/workflow/5/hardware-check", data={"is_available": True, "actor_id": 1}).status_code, 400)
        manager_headers = self.headers("manager.de@example.com")
        users = self.client.get("/api/users", headers=manager_headers).json
        self.assertEqual({u["id"] for u in users}, {3, 5, 7})
        self.assertEqual(self.client.get("/api/users/8/timeline", headers=manager_headers).status_code, 403)
        own = self.client.get("/api/users", headers=self.headers("employee3@example.com")).json
        self.assertEqual([u["id"] for u in own], [7])
        filtered = self.client.get("/api/users?role=EMPLOYEE&status=ACTIVE&manager_id=3", headers=self.headers("hr@example.com")).json
        self.assertEqual([u["id"] for u in filtered], [7])
        self.assertNotIn("password_hash", filtered[0])
        for query in ("role=ADMIN", "status=BAD", "manager_id=-1", "limit=0", "offset=-1", "extra=1"):
            self.assertEqual(self.client.get("/api/users?" + query, headers=manager_headers).status_code, 400)

    def test_invalid_data_rolls_back(self):
        bad_values = [{"timezone": "Mars/Olympus"}, {"email": "not-email"}, {"full_name": "  "},
                      {"start_date": "2026-01-01T09:00:00"}, {"manager_id": 2}, {"role": "IT"}]
        for values in bad_values:
            self.assertEqual(self.post("/workflow/onboard", "hr@example.com", self.employee(**values)).status_code, 400)
        self.assertEqual(self.post("/workflow/5/hardware-check", data={"is_available": "false"}).status_code, 400)
        self.assertEqual(self.post("/workflow/5/hardware-check", data={"is_available": True}).status_code, 200)
        with self.sessions() as db:
            self.assertEqual(db.scalar(select(func.count()).select_from(User)), 8)
            self.assertEqual(db.scalar(select(func.count()).select_from(AuditLog).where(
                AuditLog.target_user_id == 5, AuditLog.action == "HARDWARE_CHECK_PASSED")), 1)
        self.assertEqual(self.post("/workflow/5/hardware-check", data={"is_available": True}).status_code, 400)
        self.assertEqual(self.post("/workflow/999/activate").status_code, 404)

    def test_duplicate_email_case_insensitive(self):
        self.assertEqual(self.post("/workflow/onboard", "hr@example.com", self.employee(email="HR@EXAMPLE.COM")).status_code, 400)

    def test_onboarding_rejection_requires_reason_and_is_visible_to_requester(self):
        created = self.post("/workflow/onboard", "hr@example.com", self.employee())
        user_id = created.json["id"]
        path = f"/workflow/{user_id}/reject"
        self.assertEqual(self.post(path, data={"reason": "  "}).status_code, 400)
        response = self.post(path, data={"reason": "Role request is outside the approved access policy"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json["status"], "REJECTED")
        timeline = self.client.get(f"/api/users/{user_id}/timeline", headers=self.headers("hr@example.com")).json
        rejection = timeline["audit_logs"][-1]
        self.assertEqual(rejection["action"], "ONBOARDING_REJECTED")
        self.assertEqual(rejection["comment"], "Role request is outside the approved access policy")
        notice = self.client.get("/api/notifications/1", headers=self.headers("hr@example.com")).json
        self.assertTrue(any("outside the approved access policy" in item["message"] for item in notice))

    def test_offboarding_retention_plan_requires_approved_duration_and_legal_basis(self):
        path = "/workflow/7/offboard"
        self.assertEqual(self.post(path, "hr@example.com", self.offboarding(
            retention_plan="STANDARD", retention_days=90)).status_code, 400)
        self.assertEqual(self.post(path, "hr@example.com", self.offboarding(
            retention_plan="LONG", retention_days=365, retention_purpose="Legal retention and dispute handling")).status_code, 200)
        with self.sessions() as db:
            log = db.scalar(select(AuditLog).where(
                AuditLog.target_user_id == 7, AuditLog.action == "OFFBOARDING_SCHEDULED"))
            self.assertIn("6(1)(f)", log.comment)
            self.assertIn("365 jours", log.comment)
            self.assertIn("Legal retention and dispute handling", log.comment)

    def test_employee_sessions_revoked_at_departure(self):
        employee_headers = self.headers("employee3@example.com")
        response = self.post("/workflow/7/offboard", "hr@example.com",
                             self.offboarding((utcnow() + timedelta(days=1)).isoformat()))
        self.assertEqual(response.status_code, 200, response.json)
        self.assertEqual(self.client.get("/api/auth/me", headers=employee_headers).status_code, 200)
        self.assertTrue(self.post("/workflow/7/simulate-departure").json["triggered"])
        self.assertEqual(self.client.get("/api/auth/me", headers=employee_headers).status_code, 401)
        self.assertEqual(self.client.post("/api/auth/login", json={"email": "employee3@example.com", "password": self.password}).status_code, 401)
        with self.sessions() as db:
            self.assertEqual(db.scalar(select(func.count()).select_from(AuthSession).where(AuthSession.user_id == 7)), 0)

    def test_inactive_employees_cannot_login(self):
        for email in ["employee1@example.com", "employee2@example.com", "employee4@example.com"]:
            self.assertEqual(self.client.post("/api/auth/login", json={"email": email, "password": self.password}).status_code, 401)

    def test_notifications_are_private_and_read_is_idempotent(self):
        it_headers = self.headers("it@example.com")
        self.assertEqual(self.client.get("/api/notifications/4", headers=it_headers).status_code, 403)
        inbox = self.client.get("/api/notifications/2?unread=true", headers=it_headers).json
        self.assertTrue(inbox)
        nid = inbox[0]["id"]
        for _ in range(2):
            result = self.client.patch(f"/api/notifications/{nid}/read", json={}, headers=it_headers)
            self.assertTrue(result.json["is_read"])
        self.assertEqual(self.client.patch(f"/api/notifications/{nid}/read", json={}, headers=self.headers("hr@example.com")).status_code, 403)
        unread = self.client.get("/api/notifications/2?unread=true", headers=it_headers).json
        self.assertNotIn(nid, [n["id"] for n in unread])

    def test_reminders_boundary_overdue_and_repeat(self):
        now = datetime(2026, 12, 3, 12, tzinfo=timezone.utc)
        with self.sessions() as db:
            user = db.get(User, 8)
            user.mailbox_end_date = now + timedelta(days=3, seconds=1)
            db.commit()
            workflow = WorkflowEngine(db, clock=lambda: now)
            self.assertEqual(workflow.trigger_closure_reminders(), [])
            user.mailbox_end_date = now + timedelta(days=3)
            db.commit()
            self.assertEqual([u.id for u in workflow.trigger_closure_reminders()], [8])
            db.commit()
            self.assertEqual(workflow.trigger_closure_reminders(), [])
            log = db.scalar(select(AuditLog).where(AuditLog.action == "CLOSURE_REMINDER_TRIGGERED"))
            self.assertIsNone(log.actor_id)
            self.assertEqual(log.actor_role, "SYSTEM")
            user.status = Status.MAILBOX_MONITORING
            user.mailbox_end_date = now - timedelta(days=5)
            db.commit()
            self.assertEqual(len(workflow.trigger_closure_reminders()), 1)

    def test_job_cli_and_demo_disabled(self):
        self.app.config["DEMO_MODE"] = False
        self.assertEqual(self.post("/workflow/8/simulate-reminder").status_code, 403)
        runner = self.app.test_cli_runner()
        result = runner.invoke(args=["send-reminders"])
        self.assertEqual(result.exit_code, 0, result.output)
        self.assertIn("1 user(s)", result.output)
        self.assertIn("0 user(s)", runner.invoke(args=["send-reminders"]).output)

    def test_optimistic_lock_prevents_lost_confirmation(self):
        with self.sessions() as db:
            db.get(User, 8).status = Status.REMINDER_SENT
            db.commit()
        with self.sessions() as first, self.sessions() as second:
            a = first.get(User, 8)
            b = second.get(User, 8)
            WorkflowEngine(first).confirm_closure(2, a.id)
            first.commit()
            with self.assertRaises(StaleDataError):
                WorkflowEngine(second).confirm_closure(4, b.id)
                second.commit()
            second.rollback()
            WorkflowEngine(second).confirm_closure(4, 8)
            second.commit()
            self.assertEqual(second.get(User, 8).status, Status.CLOSED)
            logs = list(second.scalars(select(AuditLog).where(AuditLog.target_user_id == 8,
                                          AuditLog.action == "MANAGER_CLOSURE_CONFIRMED")))
            self.assertEqual(len(logs), 1)

    def test_logout_and_expiry(self):
        headers = self.headers("hr@example.com")
        self.assertEqual(self.client.post("/api/auth/logout", json={}, headers=headers).status_code, 200)
        self.assertEqual(self.client.get("/api/auth/me", headers=headers).status_code, 401)
        headers = self.headers("it@example.com")
        with self.sessions() as db:
            session = db.scalar(select(AuthSession).where(AuthSession.user_id == 2))
            session.expires_at = utcnow() - timedelta(seconds=1)
            db.commit()
        self.assertEqual(self.client.get("/api/auth/me", headers=headers).status_code, 401)

    def test_login_throttled_and_password_never_echoed(self):
        for _ in range(10):
            response = self.client.post("/api/auth/login", json={"email": "hr@example.com", "password": "wrong"})
            self.assertEqual(response.status_code, 401)
        response = self.client.post("/api/auth/login", json={"email": "hr@example.com", "password": self.password})
        self.assertEqual(response.status_code, 429)
        self.assertEqual(response.headers["Retry-After"], "900")
        self.assertNotIn(self.password, response.get_data(as_text=True))

    def test_malformed_json_and_empty_fields(self):
        headers = self.headers("hr@example.com")
        response = self.client.post("/api/workflow/onboard", data="{bad", content_type="application/json", headers=headers)
        self.assertEqual(response.status_code, 400)
        self.assertIn("error", response.json)
        self.assertEqual(self.client.post("/api/workflow/onboard", json=[], headers=headers).status_code, 400)
        self.assertEqual(self.post("/workflow/7/offboard", "hr@example.com",
                                   self.offboarding("2026-12-01T12:00:00Z", retention_days=-1)).status_code, 400)

    def test_local_dates_handle_daylight_saving(self):
        with self.sessions() as db:
            manager = db.get(User, 4)
            before = datetime(2026, 3, 8, 6, 30, tzinfo=timezone.utc)
            after = before + timedelta(hours=1)
            self.assertIn("01:30 EST (-0500)", WorkflowEngine.local_date(before, manager))
            self.assertIn("03:30 EDT (-0400)", WorkflowEngine.local_date(after, manager))

    def test_failed_notification_rolls_back_transition_and_audit(self):
        with self.sessions() as db:
            db.get(User, 3).status = Status.CLOSED
            db.commit()
        response = self.post("/workflow/5/hardware-check", data={"is_available": False, "comment": "Laptop is unavailable"})
        self.assertEqual(response.status_code, 400)
        with self.sessions() as db:
            user = db.get(User, 5)
            self.assertEqual(user.status, Status.PENDING_IT_CHECK)
            self.assertIsNone(user.hardware_available)
            self.assertIsNone(user.investment_ticket_ref)
            count = db.scalar(select(func.count()).select_from(AuditLog).where(
                AuditLog.target_user_id == 5, AuditLog.action == "HARDWARE_CHECK_FAILED"))
            self.assertEqual(count, 0)

    def test_admin_password_cli_enables_new_account_and_revokes_sessions(self):
        runner = self.app.test_cli_runner()
        password = "Replacement-password-123!"
        result = runner.invoke(args=["create-staff", "--email", "new.it@example.com", "--name", "New IT",
                                     "--role", "IT"], input=password + "\n" + password + "\n")
        self.assertEqual(result.exit_code, 0, result.output)
        response = self.client.post("/api/auth/login", json={"email": "new.it@example.com", "password": password})
        self.assertEqual(response.status_code, 200, response.json)
        header = {"Authorization": "Bearer " + response.json["access_token"]}
        new_password = "Updated-password-456!"
        result = runner.invoke(args=["set-password", "new.it@example.com"], input=new_password + "\n" + new_password + "\n")
        self.assertEqual(result.exit_code, 0, result.output)
        self.assertEqual(self.client.get("/api/auth/me", headers=header).status_code, 401)
        self.assertEqual(self.client.post("/api/auth/login", json={"email": "new.it@example.com", "password": new_password}).status_code, 200)

    def test_retention_overflow_is_validation_error_and_atomic(self):
        result = self.post("/workflow/7/offboard", "hr@example.com", self.offboarding("9999-12-31T00:00:00Z"))
        self.assertEqual(result.status_code, 400, result.json)
        with self.sessions() as db:
            user = db.get(User, 7)
            self.assertEqual(user.status, Status.ACTIVE)
            self.assertIsNone(user.departure_date)

    def test_frontend_served_with_local_assets_and_security_headers(self):
        response = self.client.get('/')
        self.assertEqual(response.status_code, 200)
        self.assertIn('text/html', response.content_type)
        html = response.get_data(as_text=True)
        self.assertTrue('id="main"' in html or 'id="root"' in html)
        self.assertIn("frame-ancestors 'none'", response.headers['Content-Security-Policy'])
        for path in ['/static/app.css', '/static/app.js', '/static/i18n.js']:
            with self.client.get(path) as asset_response:
                self.assertEqual(asset_response.status_code, 200)
        with self.client.get('/images/flaktgroup-logo.webp') as image:
            self.assertEqual(image.status_code, 200)
            self.assertEqual(image.content_type, 'image/webp')

    def test_checklist_persists_is_private_and_audited(self):
        path = '/api/users/7/checklist'
        employee = self.headers('employee3@example.com')
        self.assertEqual(self.client.get(path).status_code, 401)
        self.assertEqual(self.client.get(path, headers=self.headers('manager.us@example.com')).status_code, 403)
        self.assertEqual(self.client.patch(path + '/identity', json={'completed': True},
                                         headers=self.headers('hr@example.com')).status_code, 403)
        response = self.client.patch(path + '/identity', json={'completed': True}, headers=employee)
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json['completed'])
        response = self.app.test_client().get(path, headers=employee)
        self.assertTrue(next(step for step in response.json if step['key'] == 'identity')['completed'])
        self.client.patch(path + '/identity', json={'completed': True}, headers=employee)
        with self.sessions() as db:
            logs = list(db.scalars(select(AuditLog).where(AuditLog.action == 'ONBOARDING_STEP_UPDATED')))
            self.assertEqual(len(logs), 1)
            self.assertEqual(logs[0].actor_id, 7)
        self.assertEqual(self.client.patch(path + '/unknown', json={'completed': True}, headers=employee).status_code, 404)
        self.assertEqual(self.client.patch(path + '/identity', json={'completed': 'true'}, headers=employee).status_code, 400)

    def test_demo_actor_options_and_server_action_permissions(self):
        self.assertEqual(self.client.get('/api/demo/actors').status_code, 401)
        choices = self.client.get('/api/demo/actors', headers=self.headers('hr@example.com')).json
        self.assertEqual(len(choices), 5)
        self.assertNotIn('password_hash', choices[0])
        users = self.client.get('/api/users?role=EMPLOYEE', headers=self.headers('it@example.com')).json
        pending = next(user for user in users if user['status'] == 'PENDING_IT_CHECK')
        self.assertTrue(pending['pending_actions'][0]['can_execute'])
        self.app.config['DEMO_MODE'] = False
        self.assertEqual(self.client.get('/api/demo/actors', headers=self.headers('hr@example.com')).json, [])
        self.assertFalse(self.client.get('/api/config').json['demo_mode'])

    def test_session_extension_requires_auth_and_preserves_revocation(self):
        self.assertEqual(self.client.post('/api/auth/refresh', json={}).status_code, 401)
        headers = self.headers('employee3@example.com')
        with self.sessions() as db:
            session = db.scalar(select(AuthSession).where(AuthSession.user_id == 7))
            session.expires_at = utcnow() + timedelta(minutes=2)
            db.commit()
        response = self.client.post('/api/auth/refresh', json={}, headers=headers)
        self.assertEqual(response.status_code, 200)
        self.assertGreater(datetime.fromisoformat(response.json['expires_at']), utcnow() + timedelta(hours=7))
        self.post('/workflow/7/offboard', 'hr@example.com',
                  self.offboarding((utcnow() + timedelta(days=1)).isoformat()))
        self.assertEqual(self.client.post('/api/auth/refresh', json={}, headers=headers).status_code, 200)
        self.post('/workflow/7/simulate-departure')
        self.assertEqual(self.client.post('/api/auth/refresh', json={}, headers=headers).status_code, 401)

    def test_demo_actor_switch_is_guarded_and_returns_real_scoped_session(self):
        headers = self.headers('hr@example.com')
        response = self.client.post('/api/demo/switch-actor', json={'email':'manager.us@example.com'}, headers=headers)
        self.assertEqual(response.status_code, 200, response.json)
        manager_headers = {'Authorization': 'Bearer ' + response.json['access_token']}
        self.assertEqual(response.json['user']['preferred_language'], 'EN')
        visible = self.client.get('/api/users', headers=manager_headers).json
        self.assertEqual({u['id'] for u in visible}, {4,6,8})
        self.assertEqual(self.client.post('/api/demo/switch-actor', json={'email':'employee3@example.com'}, headers=headers).status_code, 200)
        self.assertEqual(self.client.post('/api/demo/switch-actor', json={'email':'unknown@example.com'}, headers=headers).status_code, 403)
        self.app.config['DEMO_MODE'] = False
        self.assertEqual(self.client.post('/api/demo/switch-actor', json={'email':'it@example.com'}, headers=headers).status_code, 403)
        self.assertNotIn('id="actor-switch"', self.client.get('/').get_data(as_text=True))

    def test_audit_cannot_be_updated_or_deleted_through_sql(self):
        for statement in ["UPDATE audit_logs SET comment='changed'", 'DELETE FROM audit_logs']:
            with self.sessions() as db:
                with self.assertRaises(IntegrityError):
                    db.execute(text(statement))
                    db.commit()
                db.rollback()

    def test_offboarding_records_both_stages_in_order(self):
        response = self.post('/workflow/7/offboard','hr@example.com',self.offboarding())
        self.assertEqual(response.status_code,200)
        self.assertEqual(response.json['status'], 'OFFBOARDING_INITIATED')
        effective = self.post('/workflow/7/simulate-departure')
        self.assertEqual(effective.json['user']['status'], 'MAILBOX_MONITORING')
        with self.sessions() as db:
            events=list(db.scalars(select(AuditLog).where(AuditLog.target_user_id==7).order_by(AuditLog.id.desc()).limit(2)))
            self.assertEqual([event.action for event in reversed(events)], ['OFFBOARDING_SCHEDULED','OFFBOARDING_STARTED'])

    def test_scheduled_departure_waits_for_target_date(self):
        target = utcnow() + timedelta(days=1)
        with self.sessions() as db:
            workflow = WorkflowEngine(db, clock=lambda: target - timedelta(hours=1))
            user = workflow.initiate_offboarding(1, 7, self.offboarding(target.isoformat()))
            db.commit()
            self.assertEqual(user.status, Status.OFFBOARDING_INITIATED)
            self.assertEqual(workflow.process_scheduled_offboardings(), [])
            user = db.get(User, 7)
            self.assertEqual(user.status, Status.OFFBOARDING_INITIATED)
            workflow.clock = lambda: target + timedelta(seconds=1)
            self.assertEqual([row.id for row in workflow.process_scheduled_offboardings()], [7])
            self.assertEqual(db.get(User, 7).status, Status.MAILBOX_MONITORING)


if __name__ == "__main__":
    unittest.main()
