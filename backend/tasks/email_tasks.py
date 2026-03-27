from celery_app import celery_app
from app import app
from utils.email_utils import send_email_notification


@celery_app.task(name="email.send_notification", bind=True, max_retries=3, default_retry_delay=10)
def send_email_task(
    self,
    to_email: str,
    subject: str,
    body: str,
    html_body: str | None = None,
    attachments: list[dict] | None = None,
    cc_emails: list[str] | None = None,
) -> None:
    """
    Celery task wrapper for sending notification emails.
    """
    try:
        with app.app_context():
            send_email_notification(
                to_email,
                subject,
                body,
                html_body=html_body,
                attachments=attachments,
                cc_emails=cc_emails,
            )
    except Exception as exc:
        raise self.retry(exc=exc)
