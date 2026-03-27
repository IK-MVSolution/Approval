from flask import Blueprint, jsonify, request
from models import PushSubscription
from utils.push_utils import send_web_push
from extensions import db
import os
from dotenv import load_dotenv

# ✅ โหลด .env ตรงนี้แน่ ๆ
env_path = os.path.join(os.path.dirname(__file__), '..', '.env')
load_dotenv(dotenv_path=env_path)
print("📂 Loaded .env from:", os.path.abspath(env_path))
print("🔑 PUBLIC KEY =", os.getenv("VAPID_PUBLIC_KEY"))

push_bp = Blueprint("push", __name__, url_prefix="/api/push")

@push_bp.route("/public-key", methods=["GET"])
def get_public_key():
    public_key = os.getenv("VAPID_PUBLIC_KEY")
    return jsonify({"publicKey": public_key})
@push_bp.route("/test", methods=["POST"])
def test_push():
    """
    🧪 ทดสอบส่ง Notification ไปยัง Subscription ล่าสุด
    """
    from utils.push_utils import send_web_push
    from models import PushSubscription

    sub = PushSubscription.query.order_by(PushSubscription.id.desc()).first()
    if not sub:
        return jsonify({"error": "❌ No subscriptions found"}), 404

    # ✅ เนื้อหาข้อความทดสอบ
    payload = {
        "title": "NHK Notification",
        "message": "ทดสอบแจ้งเตือนสำเร็จ 🎉 จากระบบ NHK SPRING APPROVAL",
    }

    try:
        send_web_push(sub.subscription_info, payload)
        return jsonify({"success": True, "message": "✅ Push sent successfully!"})
    except Exception as e:
        return jsonify({"error": str(e)}), 500
# routes/push.py
from flask import Blueprint, request, jsonify
from pywebpush import webpush, WebPushException
import json, os

push_bp = Blueprint("push", __name__)

# เก็บ subscriptions ในหน่วยความจำ (จะหายเมื่อ restart server)
subscriptions = []

# ✅ ส่ง public key ให้ frontend ใช้ตอน subscribe
@push_bp.route("/api/push/public-key", methods=["GET"])
def get_public_key():
    public_key = os.getenv("VAPID_PUBLIC_KEY")
    return jsonify({"publicKey": public_key})

# ✅ รับ subscription object จาก frontend
@push_bp.route("/api/push/subscribe", methods=["POST"])
def subscribe():
    data = request.get_json()
    if not data:
        return jsonify({"error": "Invalid subscription data"}), 400

    # ป้องกันซ้ำ
    if data not in subscriptions:
        subscriptions.append(data)

    print(f"✅ New subscription added: {len(subscriptions)} total")
    return jsonify({"message": "Subscribed successfully!"})

# ✅ ทดสอบส่ง Push ไปหา browser ที่ subscribe แล้ว
@push_bp.route("/api/push/test", methods=["POST"])
def send_push_test():
    if not subscriptions:
        return jsonify({"error": "❌ No subscriptions found"})

    vapid_private_key = os.getenv("VAPID_PRIVATE_KEY")
    vapid_claims = {"sub": f"mailto:{os.getenv('VAPID_CLAIM_EMAIL', 'admin@company.com')}"}

    payload = json.dumps({"title": "✅ Test notification from NHK"})

    for sub in subscriptions:
        try:
            webpush(
                subscription_info=sub,
                data=payload,
                vapid_private_key=vapid_private_key,
                vapid_claims=vapid_claims
            )
        except WebPushException as e:
            print("❌ Push failed:", repr(e))

    return jsonify({"message": "✅ Push notifications sent!"})
