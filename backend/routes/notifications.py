from flask import Blueprint, jsonify, request

from sqlalchemy import func

from extensions import db
from models import Notification
from utils.email_utils import schedule_email_notification

notifications_bp = Blueprint("notifications", __name__)


def _serialize_notification(note: Notification) -> dict:
    return {
        "id": note.id,
        "title": note.title,
        "message": note.message,
        "isRead": bool(note.is_read),
        "createdAt": note.created_at.isoformat() if note.created_at else None,
    }


@notifications_bp.route("/api/notifications", methods=["GET"])
def get_notifications():
    email = (request.args.get("email") or "").strip()
    limit = request.args.get("limit", type=int) or 50
    include_read = (request.args.get("include_read") or "true").lower() not in {"false", "0", "no"}

    if not email:
        return jsonify({"items": [], "unreadCount": 0}), 200

    normalized_email = email.lower()
    base_query = Notification.query.filter(func.lower(Notification.user_email) == normalized_email)
    unread_total = base_query.filter_by(is_read=False).count()

    items_query = base_query.order_by(Notification.created_at.desc())
    if not include_read:
        items_query = items_query.filter_by(is_read=False)

    items = items_query.limit(limit).all()

    return jsonify(
        {
            "items": [_serialize_notification(note) for note in items],
            "unreadCount": unread_total,
        }
    ), 200


@notifications_bp.route("/api/notifications/mark-all-read", methods=["POST"])
def mark_all_notifications_read():
    data = request.get_json() or {}
    email = (data.get("email") or "").strip()
    if not email:
        return jsonify({"message": "Email is required"}), 400

    normalized_email = email.lower()
    notes = Notification.query.filter(
        func.lower(Notification.user_email) == normalized_email,
        Notification.is_read.is_(False),
    ).all()
    updated = 0
    for note in notes:
        note.is_read = True
        updated += 1

    if updated:
        db.session.commit()

    return jsonify({"message": "Notifications updated", "updated": updated}), 200


@notifications_bp.route("/api/notifications/<int:notification_id>/read", methods=["PATCH"])
def mark_notification_read(notification_id: int):
    note = Notification.query.get(notification_id)
    if not note:
        return jsonify({"message": "Notification not found"}), 404

    if not note.is_read:
        note.is_read = True
        db.session.commit()

    return jsonify({"message": "Notification updated"}), 200


@notifications_bp.route("/api/notifications", methods=["POST"])
def create_notification():
    data = request.get_json() or {}
    email = (data.get("user_email") or "").strip()
    title = data.get("title") or "Notification"
    message = data.get("message") or ""

    if not email:
        return jsonify({"message": "user_email is required"}), 400

    note = Notification(
        user_email=email.lower(),
        title=title,
        message=message,
    )
    db.session.add(note)
    db.session.commit()

    try:
        schedule_email_notification(email, title, message)
    except Exception:
        # email errors shouldn't break the API response
        pass

    return jsonify({"status": "ok", "notification": _serialize_notification(note)}), 201
