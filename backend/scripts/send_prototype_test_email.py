#!/usr/bin/env python3
"""One-off: send prototype stage-update email to admin@company.com for preview."""
import sys
import os

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app import create_app
from models import PrototypeDocument
from utils.email_utils import schedule_email_notification


def main():
    app = create_app()
    with app.app_context():
        from routes.prototype import _build_stage_update_email

        doc = PrototypeDocument.query.filter(PrototypeDocument.doc_no.like("DEV-%")).first()
        if not doc:
            doc = PrototypeDocument.query.first()
        if not doc:
            print("No prototype document found.")
            sys.exit(1)

        stage = "conditional"
        approve_date = "2026-03-20"
        comment = "ทดสอบส่งเมล์ — กรุณาตรวจสอบรูปแบบ"
        actor_name = "Test Sender"

        subject, body, html_body = _build_stage_update_email(
            doc,
            stage=stage,
            approve_date=approve_date,
            comment=comment,
            actor_name=actor_name,
        )
        schedule_email_notification(
            "admin@company.com",
            subject,
            body,
            html_body=html_body,
        )
        print(f"Email sent to admin@company.com")
        print(f"  Doc: {doc.doc_no} | Stage: {stage}")


if __name__ == "__main__":
    main()
