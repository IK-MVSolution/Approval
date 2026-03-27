from flask import Blueprint, request, jsonify, current_app, render_template
from werkzeug.security import check_password_hash, generate_password_hash
from models import User, db
from extensions import limiter
from utils.email_utils import schedule_email_notification
from utils.audit import record_audit_log
from utils.azure_ad import AzureADValidationError, validate_azure_ad_token
import jwt
import datetime
import os
from functools import wraps
from sqlalchemy import func
from typing import Any, Dict

auth_bp = Blueprint("auth", __name__)


def _issue_access_token(user: User) -> str:
    token = jwt.encode(
        {
            "sub": str(user.id),
            "user_id": user.id,
            "role": user.role,
            "exp": datetime.datetime.utcnow() + datetime.timedelta(hours=12),
        },
        current_app.config["SECRET_KEY"],
        algorithm="HS256",
    )
    if isinstance(token, bytes):
        token = token.decode("utf-8")
    return token


def _serialize_user(user: User) -> Dict[str, Any]:
    return {
        "id": user.id,
        "employee_id": user.employee_id,
        "name": user.name,
        "email": user.email,
        "role": user.role,
        "system_role": user.system_role,
        "department": user.department,
        "position": user.position,
        "must_change_password": bool(user.must_change_password),
    }


def _find_user_by_email(raw_email: str) -> User | None:
    """
    Look up user by email while keeping the indexed path fast for normalized
    addresses. Falls back to case-insensitive scan for legacy records.
    """
    normalized = (raw_email or "").strip().lower()
    if not normalized:
        return None

    user = User.query.filter_by(email=normalized).first()
    if user:
        return user

    return User.query.filter(func.lower(User.email) == normalized).first()


def _update_login_metadata(user: User, provider: str) -> None:
    user.login_provider = provider
    user.last_login_at = datetime.datetime.utcnow()


def _azure_ad_config() -> Dict[str, Any]:
    return {
        "tenant_id": current_app.config.get("AZURE_AD_TENANT_ID"),
        "client_id": current_app.config.get("AZURE_AD_CLIENT_ID"),
        "allowed_domains": current_app.config.get("AZURE_AD_ALLOWED_DOMAINS") or [],
        "auto_provision": current_app.config.get("AZURE_AD_AUTO_PROVISION", False),
        "default_role": current_app.config.get("AZURE_AD_DEFAULT_ROLE", "user"),
    }

# ✅ decorator สำหรับตรวจสอบ token (รองรับ token เก่า)
def token_required(f):
    @wraps(f)
    def decorated(*args, **kwargs):
        token = None
        if "Authorization" in request.headers:
            auth_header = request.headers["Authorization"]
            if auth_header.startswith("Bearer "):
                token = auth_header.split(" ")[1]

        if not token:
            return jsonify({"error": "Token missing"}), 401

        try:
            data = jwt.decode(token, current_app.config["SECRET_KEY"], algorithms=["HS256"])
            
            # ✅ รองรับทั้ง token เก่า (user_id) และ token ใหม่ (sub)
            user_id = data.get("sub") or data.get("user_id")
            
            if not user_id:
                return jsonify({"error": "Invalid token format"}), 401
                
            current_user = User.query.get(user_id)
            if not current_user:
                return jsonify({"error": "User not found"}), 404
        except jwt.ExpiredSignatureError:
            return jsonify({"error": "Token expired"}), 401
        except jwt.InvalidTokenError:
            return jsonify({"error": "Invalid token"}), 401

        return f(current_user, *args, **kwargs)
    return decorated


@auth_bp.post("/login")
@limiter.limit("60/minute")
def login():
    print(f"🔔 LOGIN ATTEMPT FROM: {request.remote_addr}")
    print(f"👉 Origin: {request.headers.get('Origin')}")
    print(f"👉 User-Agent: {request.headers.get('User-Agent')}")
    
    data = request.get_json() or {}
    email_input = data.get("email", "")
    password = data.get("password", "")

    user = _find_user_by_email(email_input)
    if not user or not user.password_hash or not check_password_hash(user.password_hash, password):
        return jsonify({"error": "Invalid credentials"}), 401

    _update_login_metadata(user, "local")
    record_audit_log(
        module="auth",
        action="login_success",
        actor_email=user.email,
        actor_role=user.role,
        actor_name=user.name,
        description=f"{user.email} logged in successfully.",
        metadata={"provider": "local"},
    )
    db.session.flush()

    token = _issue_access_token(user)
    db.session.commit()
    return jsonify({
        "token": token,
        "user": _serialize_user(user),
    }), 200


@auth_bp.post("/sso/exchange")
def exchange_sso_token():
    config = _azure_ad_config()
    tenant_id = config.get("tenant_id")
    client_id = config.get("client_id")

    if not tenant_id or not client_id:
        return jsonify({"error": "SSO is not configured"}), 503

    data = request.get_json() or {}
    id_token = data.get("id_token") or data.get("token")
    if not id_token:
        return jsonify({"error": "id_token is required"}), 400

    try:
        claims = validate_azure_ad_token(
            id_token=id_token,
            tenant_id=tenant_id,
            client_id=client_id,
        )
    except AzureADValidationError as exc:
        current_app.logger.warning("Azure AD login rejected: %s", exc)
        return jsonify({"error": "Invalid SSO token"}), 401

    email = (
        claims.get("preferred_username")
        or claims.get("email")
        or claims.get("upn")
        or ""
    ).lower()
    aad_object_id = (claims.get("oid") or claims.get("sub") or "").lower() or None
    aad_upn = claims.get("upn") or claims.get("preferred_username")

    if not email:
        return jsonify({"error": "SSO token missing email/UPN claim"}), 400

    allowed_domains = config.get("allowed_domains") or []
    if allowed_domains:
        domain = email.split("@")[-1]
        if domain not in allowed_domains:
            return jsonify({"error": "Email domain is not allowed"}), 403

    user = None
    if aad_object_id:
        user = User.query.filter_by(aad_object_id=aad_object_id).first()
    if not user:
        user = User.query.filter(func.lower(User.email) == email).first()

    created = False
    if not user and not config.get("auto_provision"):
        return jsonify({"error": "User is not authorized for this system"}), 403

    if not user:
        user = User(
            name=claims.get("name") or email.split("@", 1)[0],
            email=email,
            role=config.get("default_role") or "user",
            aad_object_id=aad_object_id,
            aad_upn=aad_upn,
            login_provider="azure_ad",
        )
        db.session.add(user)
        created = True
    else:
        if aad_object_id and user.aad_object_id != aad_object_id:
            user.aad_object_id = aad_object_id
        if aad_upn and user.aad_upn != aad_upn:
            user.aad_upn = aad_upn
        user.login_provider = "azure_ad"

    _update_login_metadata(user, "azure_ad")

    record_audit_log(
        module="auth",
        action="login_success",
        actor_email=user.email,
        actor_role=user.role,
        actor_name=user.name,
        description=f"{user.email} logged in via Azure AD.",
        metadata={
            "provider": "azure_ad",
            "aad_object_id": aad_object_id,
            "auto_provisioned": created,
        },
    )

    db.session.flush()
    token = _issue_access_token(user)
    db.session.commit()

    return jsonify({
        "token": token,
        "user": _serialize_user(user),
    }), 200


@auth_bp.get("/me")
@token_required
def get_me(current_user):
    return jsonify({"user": _serialize_user(current_user)}), 200


@auth_bp.put("/me")
@token_required
def update_me(current_user):
    data = request.get_json() or {}
    name = (data.get("name") or "").strip()

    if not name:
        return jsonify({"error": "Name is required"}), 400
    if len(name) > 100:
        return jsonify({"error": "Name is too long"}), 400

    current_user.name = name
    db.session.commit()
    return jsonify({"user": _serialize_user(current_user)}), 200

# ✅ Verify Token – ตรวจสอบว่า token ยังไม่หมดอายุ
@auth_bp.get("/verify")
def verify_token():
    auth_header = request.headers.get("Authorization", "")
    if not auth_header.startswith("Bearer "):
        return jsonify({"error": "Missing or invalid token"}), 401

    token = auth_header.split("Bearer ")[1]
    try:
        decoded = jwt.decode(token, current_app.config["SECRET_KEY"], algorithms=["HS256"])
        
        # ✅ รองรับทั้ง token เก่าและใหม่
        user_id = decoded.get("sub") or decoded.get("user_id")
        
        if not user_id:
            return jsonify({"error": "Invalid token format"}), 401
            
        user = User.query.get(user_id)
        if not user:
            return jsonify({"error": "User not found"}), 404

        return jsonify({
            "user": {
                "id": user.id,
                "employee_id": user.employee_id,
                "name": user.name,
                "role": user.role,
                "system_role": user.system_role,
                "email": user.email,
                "department": user.department,
                "position": user.position,
                "must_change_password": bool(user.must_change_password),
            }
        }), 200

    except jwt.ExpiredSignatureError:
        return jsonify({"error": "Token expired"}), 401
    except jwt.InvalidTokenError:
        return jsonify({"error": "Invalid token"}), 401


# ✅ เปลี่ยนรหัสผ่าน (Change Password)
@auth_bp.put("/change-password")
@token_required
def change_password(current_user):
    data = request.get_json() or {}
    old_password = data.get("old_password", "")
    new_password = data.get("new_password", "")

    if not old_password or not new_password:
        return jsonify({"error": "Missing fields"}), 400

    if not current_user.password_hash or not check_password_hash(current_user.password_hash, old_password):
        return jsonify({"error": "Old password incorrect"}), 400

    current_user.password_hash = generate_password_hash(new_password)
    current_user.must_change_password = False
    db.session.commit()

    return jsonify({"message": "Password updated successfully"}), 200


# ✅ ลืมรหัสผ่าน (Forgot Password)
@auth_bp.post("/forgot-password")
def forgot_password():
    data = request.get_json() or {}
    email = data.get("email", "").lower()

    if not email:
        return jsonify({"error": "Email is required"}), 400

    user = User.query.filter_by(email=email).first()
    if not user:
        return jsonify({"error": "User not found"}), 404

    # สร้าง token สำหรับ reset (อายุ 15 นาที)
    reset_token = jwt.encode(
        {
            "sub": str(user.id),
            "user_id": user.id,
            "exp": datetime.datetime.utcnow() + datetime.timedelta(minutes=15)
        },
        current_app.config["SECRET_KEY"],
        algorithm="HS256"
    )

    if isinstance(reset_token, bytes):
        reset_token = reset_token.decode("utf-8")

    frontend_base = (
        current_app.config.get("FRONTEND_BASE_URL")
        or os.getenv("FRONTEND_BASE_URL")
        or "http://localhost:5173"
    ).rstrip("/")
    reset_link = f"{frontend_base}/reset-password?token={reset_token}"
    expires_minutes = 15

    subject = "[NHK Approval] Password Reset Request"
    body_lines = [
        f"สวัสดี {user.name or 'ผู้ใช้งาน'},",
        "",
        "มีคำขอรีเซ็ตรหัสผ่านสำหรับบัญชีของคุณในระบบ NHK Approval System.",
        f"คุณสามารถรีเซ็ตรหัสผ่านได้ภายใน {expires_minutes} นาที โดยคลิกลิงก์ด้านล่าง:",
        reset_link,
        "",
        "หากคุณไม่ได้เป็นผู้ร้องขอ สามารถเมินอีเมลนี้ได้ ระบบจะไม่เปลี่ยนรหัสผ่านของคุณ",
        "จนกว่าจะมีการกดลิงก์ดังกล่าว",
        "",
        "ขอบคุณ,",
        "NHK Spring (Thailand) Approval System",
    ]
    body = "\n".join(body_lines)

    html_body = None
    try:
        html_body = render_template(
            "email/password_reset.html",
            user_name=user.name or "ผู้ใช้งาน",
            reset_link=reset_link,
            expires_minutes=expires_minutes,
        )
    except Exception as error:
        current_app.logger.warning("Render password reset template failed: %s", error)

    email_sent = True
    try:
        schedule_email_notification(email, subject, body, html_body=html_body)
    except Exception as error:
        current_app.logger.warning("Failed to send password reset email to %s: %s", email, error)
        email_sent = False

    payload = {"message": "Password reset link generated."}
    if current_app.config.get("DEBUG", False):
        payload["reset_link"] = reset_link
    payload["email_sent"] = email_sent

    status_code = 200 if email_sent else 202

    record_audit_log(
        module="auth",
        action="forgot_password_requested",
        actor_email=email,
        actor_role=user.role if (email_sent and user) else None,
        actor_name=user.name if (email_sent and user) else None,
        description=f"Password reset link generated for {email}",
        metadata={"email_sent": email_sent},
        commit=True,
    )

    return jsonify(payload), status_code


# ✅ รีเซ็ตรหัสผ่าน (Reset Password)
@auth_bp.post("/reset-password/<token>")
def reset_password(token):
    data = request.get_json() or {}
    new_password = data.get("new_password")

    if not new_password:
        return jsonify({"error": "New password is required"}), 400

    try:
        decoded = jwt.decode(token, current_app.config["SECRET_KEY"], algorithms=["HS256"])
        
        # ✅ รองรับทั้ง token เก่าและใหม่
        user_id = decoded.get("sub") or decoded.get("user_id")
        
        if not user_id:
            return jsonify({"error": "Invalid token format"}), 400
            
        user = User.query.get(user_id)
        if not user:
            return jsonify({"error": "User not found"}), 404

        user.password_hash = generate_password_hash(new_password)
        user.login_provider = "local"
        record_audit_log(
            module="auth",
            action="reset_password",
            actor_email=user.email,
            actor_role=user.role,
            actor_name=user.name,
            description="Password updated via reset link.",
        )
        db.session.commit()

        return jsonify({"message": "Password has been reset successfully"}), 200

    except jwt.ExpiredSignatureError:
        return jsonify({"error": "Reset token expired"}), 400
    except jwt.InvalidTokenError:
        return jsonify({"error": "Invalid reset token"}), 400
