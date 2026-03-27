import json
from flask import current_app
from pywebpush import webpush, WebPushException
import os
from dotenv import load_dotenv

# โหลดค่าจาก .env
load_dotenv()

VAPID_PUBLIC_KEY = os.getenv("VAPID_PUBLIC_KEY")
VAPID_PRIVATE_KEY = os.getenv("VAPID_PRIVATE_KEY")
VAPID_CLAIM_EMAIL = os.getenv("VAPID_CLAIM_EMAIL", "admin@company.com")


def send_web_push(subscription_info, payload):
    """ส่ง Web Push Notification"""
    try:
        webpush(
            subscription_info=subscription_info,
            data=json.dumps(payload),
            vapid_private_key=VAPID_PRIVATE_KEY,
            vapid_claims={"sub": f"mailto:{VAPID_CLAIM_EMAIL}"},
        )
        return True
    except WebPushException as ex:
        print(f"❌ Push failed: {ex}")
        return False
