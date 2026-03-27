# utils/email_utils.py
import mimetypes
import os

from flask_mail import Mail, Message
from flask import current_app

# ✅ สร้าง instance ของ Mail (แต่ยังไม่ init)
mail = Mail()

ENABLE_TASK_QUEUE = os.getenv("ENABLE_TASK_QUEUE", "0") == "1"
EMAIL_ENABLED = os.getenv("ENABLE_EMAIL", "1").strip().lower() in {"1", "true", "yes", "y", "on"}


def init_mail(app):
    """เรียกใช้ใน app.py เพื่อเชื่อม Flask-Mail"""
    mail.init_app(app)


def send_email_notification(to_email, subject, body, *, html_body=None, attachments=None, cc_emails=None):
    """ส่งอีเมลแจ้งเตือน พร้อมรองรับ HTML template"""
    logger = getattr(current_app, "logger", None)
    safe_subject = (subject or "").encode("ascii", "backslashreplace").decode("ascii")
    attachments = attachments or []
    cc_list = [str(email).strip() for email in (cc_emails or []) if str(email).strip()]
    if not EMAIL_ENABLED:
        if logger:
            logger.info("Email disabled, skip sending to %s: %s", to_email, safe_subject)
        return
    try:
        msg = Message(
            subject=subject,
            recipients=[to_email],
            cc=cc_list or None,
            body=body,
            sender=current_app.config.get("MAIL_DEFAULT_SENDER", current_app.config["MAIL_USERNAME"]),
        )

        if html_body:
            msg.html = html_body

        for attachment in attachments:
            try:
                if not isinstance(attachment, dict):
                    continue
                path = attachment.get("path")
                if not path or not os.path.isfile(path):
                    if logger:
                        logger.warning("Email attachment not found: %s", path)
                    continue
                filename = attachment.get("name") or os.path.basename(path)
                mimetype = attachment.get("mimetype") or mimetypes.guess_type(filename)[0] or "application/octet-stream"
                if "/" in mimetype:
                    content_type = mimetype
                else:
                    content_type = "application/octet-stream"
                disposition = attachment.get("disposition")
                headers = attachment.get("headers")
                if headers is not None and not isinstance(headers, dict):
                    headers = None
                with open(path, "rb") as file_handle:
                    msg.attach(
                        filename,
                        content_type,
                        file_handle.read(),
                        disposition=disposition,
                        headers=headers,
                    )
            except Exception as attach_error:
                safe_error = str(attach_error).encode("ascii", "backslashreplace").decode("ascii")
                if logger:
                    logger.warning("Email attachment error: %s", safe_error)

        # ✅ ใช้ context ของ Flask ให้แน่ใจว่า mail ทำงานใน app context เสมอ
        with current_app.app_context():
            mail.send(msg)

        if logger:
            if cc_list:
                logger.info("Email sent to %s (cc=%s): %s", to_email, ", ".join(cc_list), safe_subject)
            else:
                logger.info("Email sent to %s: %s", to_email, safe_subject)
        else:
            print(f"Email sent to {to_email}: {safe_subject}")

    except Exception as e:
        safe_error = str(e).encode("ascii", "backslashreplace").decode("ascii")
        if logger:
            logger.warning("Email send error to %s: %s", to_email, safe_error)
        else:
            print(f"Email send error to {to_email}: {safe_error}")


def schedule_email_notification(to_email, subject, body, *, html_body=None, attachments=None, cc_emails=None):
    """
    ส่งอีเมลโดยพยายามใช้คิวถ้ามีการเปิดใช้ ENABLE_TASK_QUEUE
    """
    if not EMAIL_ENABLED:
        logger = getattr(current_app, "logger", None)
        safe_subject = (subject or "").encode("ascii", "backslashreplace").decode("ascii")
        if logger:
            logger.info("Email disabled, skip scheduling to %s: %s", to_email, safe_subject)
        return
    if ENABLE_TASK_QUEUE:
        try:
            from tasks.email_tasks import send_email_task

            send_email_task.delay(
                to_email,
                subject,
                body,
                html_body=html_body,
                attachments=attachments,
                cc_emails=cc_emails,
            )
            return
        except Exception as error:
            logger = getattr(current_app, "logger", None)
            safe_error = str(error).encode("ascii", "backslashreplace").decode("ascii")
            if logger:
                logger.warning("Falling back to direct email, queue unavailable: %s", safe_error)
            else:
                print(f"Queue dispatch failed: {safe_error}")

    send_email_notification(
        to_email,
        subject,
        body,
        html_body=html_body,
        attachments=attachments,
        cc_emails=cc_emails,
    )
