import os
import random
import time

from locust import HttpUser, between, task


BASE_URL = os.getenv("BASE_URL", "http://localhost:5000")
ADMIN_EMAIL = os.getenv("ADMIN_EMAIL", "admin@company.com")
ADMIN_PASSWORD = os.getenv("ADMIN_PASSWORD", "123456")
REQUESTER_EMAIL = os.getenv("REQUESTER_EMAIL", "requester@company.com")
REQUESTER_NAME = os.getenv("REQUESTER_NAME", "Load Test Requester")
SIGNATURE = os.getenv("SIGNATURE", "loadtest-signature")


def _fallback_doc_no() -> str:
    return f"LT-{int(time.time() * 1000)}-{random.randint(1000, 9999)}"


def _derive_id(doc_no: str):
    if not doc_no:
        return None
    parts = doc_no.split("-")
    if len(parts) < 2:
        return None
    try:
        return int(parts[1])
    except ValueError:
        return None


class CleanroomUser(HttpUser):
    host = BASE_URL
    wait_time = between(1, 3)

    def on_start(self):
        self.admin_token = self._login(ADMIN_EMAIL, ADMIN_PASSWORD)

    def _login(self, email, password):
        payload = {"email": email, "password": password}
        with self.client.post(
            "/api/auth/login",
            json=payload,
            name="auth_login",
            catch_response=True,
        ) as resp:
            if resp.status_code != 200:
                resp.failure(f"login failed: {resp.status_code}")
                return None
            data = resp.json()
            return data.get("token")

    def _headers(self, token=None):
        headers = {"Content-Type": "application/json"}
        if token:
            headers["Authorization"] = f"Bearer {token}"
        return headers

    def _next_doc_no(self):
        resp = self.client.get("/api/cleanroom/next-docno", name="cleanroom_next_docno")
        if resp.status_code != 200:
            return None
        data = resp.json()
        return data.get("doc_no")

    def _submit_cleanroom(self, doc_no):
        today = time.strftime("%Y-%m-%d")
        payload = {
            "doc_no": doc_no,
            "issue_date": today,
            "import_date": today,
            "part_name": "Load Test Part",
            "part_detail": "Load test payload",
            "reason": "Load test",
            "location": "Factory",
            "remark": "locust",
            "requester_name": REQUESTER_NAME,
            "requester_email": REQUESTER_EMAIL,
            "sign_requester": SIGNATURE,
            "status": "chief_review",
        }
        resp = self.client.post(
            "/api/cleanroom/submit",
            json=payload,
            name="cleanroom_submit",
        )
        return resp.status_code == 200

    def _find_record_id(self, doc_no):
        resp = self.client.get("/api/cleanroom/list", name="cleanroom_list")
        if resp.status_code != 200:
            return None
        data = resp.json()
        if not isinstance(data, list):
            return None
        for record in data:
            if record and record.get("docNo") == doc_no:
                return record.get("id")
        return None

    def _run_actions(self, record_id):
        if not record_id or not self.admin_token:
            return
        actions = [
            {
                "action": "chief_forward",
                "chief_comment": "Load test chief review",
                "sign_chief": SIGNATURE,
            },
            {
                "action": "manager_forward",
                "mgr_comment": "Load test manager review",
                "sign_mgr": SIGNATURE,
            },
            {
                "action": "qa_review",
                "qa_result": "Approved",
                "qa_comment": "Load test qa review",
                "sign_qa_staff": SIGNATURE,
            },
            {
                "action": "qa_mgr_approve",
                "approve_comment": "Load test qa mgr approve",
                "sign_qa_mgr": SIGNATURE,
            },
        ]
        headers = self._headers(self.admin_token)
        for payload in actions:
            self.client.patch(
                f"/api/cleanroom/action/{record_id}",
                json=payload,
                headers=headers,
                name="cleanroom_action",
            )

    @task(60)
    def browse_flow(self):
        self.client.get("/api/cleanroom/dashboard?limit=6", name="cleanroom_dashboard")
        self.client.get("/api/cleanroom/pending", name="cleanroom_pending")
        self.client.get("/api/cleanroom/list", name="cleanroom_list")
        self.client.get(
            f"/api/notifications?email={REQUESTER_EMAIL}&include_read=true&limit=20",
            name="notifications_list",
        )

    @task(20)
    def submit_flow(self):
        doc_no = self._next_doc_no() or _fallback_doc_no()
        ok = self._submit_cleanroom(doc_no)
        if not ok and doc_no.startswith("DOC-"):
            self._submit_cleanroom(_fallback_doc_no())

    @task(10)
    def approve_flow(self):
        doc_no = self._next_doc_no() or _fallback_doc_no()
        if not self._submit_cleanroom(doc_no):
            return
        record_id = _derive_id(doc_no) or self._find_record_id(doc_no)
        if not record_id:
            return
        self._run_actions(record_id)
