from flask import Blueprint, request, jsonify, current_app
from werkzeug.security import generate_password_hash
from models import db, User
import jwt

users_bp = Blueprint("users", __name__)

# ✅ ฟังก์ชันช่วยตรวจสอบสิทธิ์จาก Token
def get_current_user():
    auth_header = request.headers.get("Authorization", "")
    if not auth_header.startswith("Bearer "):
        return None, jsonify({"error": "Missing or invalid token"}), 401

    token = auth_header.split("Bearer ")[1]
    try:
        decoded = jwt.decode(token, current_app.config["SECRET_KEY"], algorithms=["HS256"])
        user = User.query.get(decoded["user_id"])
        if not user:
            return None, jsonify({"error": "User not found"}), 404
        return user, None, None
    except jwt.ExpiredSignatureError:
        return None, jsonify({"error": "Token expired"}), 401
    except jwt.InvalidTokenError:
        return None, jsonify({"error": "Invalid token"}), 401


# ✅ ดึงรายชื่อผู้ใช้ทั้งหมด (เฉพาะ admin)
@users_bp.get("/")
def get_users():
    current_user, error_response, status = get_current_user()
    if error_response:
        return error_response, status
    if current_user.role != "admin":
        return jsonify({"error": "Access denied"}), 403

    users = User.query.all()
    result = [
        {
            "id": u.id,
            "employee_id": u.employee_id,
            "name": u.name,
            "email": u.email,
            "role": u.role,
            "system_role": u.system_role,
            "department": u.department,
            "position": u.position,
            "must_change_password": bool(u.must_change_password),
            "created_at": u.created_at.strftime("%Y-%m-%d %H:%M:%S")
        }
        for u in users
    ]
    return jsonify(result), 200


# ✅ เพิ่มผู้ใช้ใหม่ (เฉพาะ admin)
@users_bp.post("/")
def add_user():
    current_user, error_response, status = get_current_user()
    if error_response:
        return error_response, status
    if current_user.role != "admin":
        return jsonify({"error": "Access denied"}), 403

    data = request.get_json() or {}
    name = data.get("name")
    email = data.get("email")
    password = data.get("password")
    role = data.get("role", "user")
    system_role = (data.get("system_role") or "").strip().lower() or None
    employee_id = (data.get("employee_id") or "").strip() or None
    department = (data.get("department") or "").strip() or None
    position = (data.get("position") or "").strip() or None

    if not all([name, email, password]):
        return jsonify({"error": "Missing required fields"}), 400

    if User.query.filter_by(email=email).first():
        return jsonify({"error": "Email already exists"}), 400
    if employee_id and User.query.filter_by(employee_id=employee_id).first():
        return jsonify({"error": "Employee ID already exists"}), 400

    new_user = User(
        name=name,
        email=email.lower(),
        employee_id=employee_id,
        password_hash=generate_password_hash(password),
        role=role,
        system_role=system_role,
        department=department,
        position=position,
    )
    db.session.add(new_user)
    db.session.commit()
    return jsonify({"message": "User created successfully"}), 201


# ✅ แก้ไขข้อมูลผู้ใช้
@users_bp.put("/<int:user_id>")
def update_user(user_id):
    current_user, error_response, status = get_current_user()
    if error_response:
        return error_response, status
    if current_user.role != "admin":
        return jsonify({"error": "Access denied"}), 403

    user = User.query.get(user_id)
    if not user:
        return jsonify({"error": "User not found"}), 404

    data = request.get_json() or {}
    user.name = data.get("name", user.name)
    user.email = data.get("email", user.email)
    incoming_employee_id = data.get("employee_id")
    if incoming_employee_id is not None:
        normalized_employee_id = str(incoming_employee_id).strip() or None
        if normalized_employee_id and User.query.filter(
            User.employee_id == normalized_employee_id, User.id != user.id
        ).first():
            return jsonify({"error": "Employee ID already exists"}), 400
        user.employee_id = normalized_employee_id
    if data.get("password"):
        user.password_hash = generate_password_hash(data["password"])
    user.role = data.get("role", user.role)
    if "system_role" in data:
        user.system_role = (data.get("system_role") or "").strip().lower() or None
    if "department" in data:
        user.department = (data.get("department") or "").strip() or None
    if "position" in data:
        user.position = (data.get("position") or "").strip() or None
    if "must_change_password" in data:
        user.must_change_password = bool(data.get("must_change_password"))

    db.session.commit()
    return jsonify({"message": "User updated successfully"}), 200


# ✅ ลบผู้ใช้
@users_bp.delete("/<int:user_id>")
def delete_user(user_id):
    current_user, error_response, status = get_current_user()
    if error_response:
        return error_response, status
    if current_user.role != "admin":
        return jsonify({"error": "Access denied"}), 403

    user = User.query.get(user_id)
    if not user:
        return jsonify({"error": "User not found"}), 404

    db.session.delete(user)
    db.session.commit()
    return jsonify({"message": "User deleted successfully"}), 200
