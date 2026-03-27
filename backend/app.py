import sys, os, base64
import logging
from logging.handlers import RotatingFileHandler

sys.path.append(os.path.dirname(os.path.abspath(__file__)))

# Ensure Windows consoles don't crash on emoji/log output
for _stream in (sys.stdout, sys.stderr):
    if hasattr(_stream, "reconfigure"):
        try:
            _stream.reconfigure(encoding="utf-8", errors="replace")
        except Exception:
            pass

from typing import Optional
from dotenv import dotenv_values, load_dotenv
from flask import Flask, redirect, url_for, request, make_response, g, has_request_context, send_from_directory
from flask_admin import Admin, AdminIndexView
from flask_admin.contrib.sqla import ModelView
Bootstrap4Theme = None
try:
    from flask_admin.theme import Bootstrap4Theme as _Bootstrap4Theme
    Bootstrap4Theme = _Bootstrap4Theme
except ModuleNotFoundError:
    pass
from flask_login import current_user
from werkzeug.security import generate_password_hash
from markupsafe import Markup
from wtforms import Form, StringField, SelectField, PasswordField, TextAreaField, BooleanField
from wtforms.fields import FileField
from datetime import datetime
from extensions import db, mail, cache, limiter
from flask_jwt_extended import JWTManager
from flask_migrate import Migrate
from sqlalchemy import inspect
from sqlalchemy.exc import SQLAlchemyError
from werkzeug.datastructures import FileStorage
from observability import init_observability, instrument_blueprint
from utils.image_utils import normalize_image_data_url


# --------------------------------------------------
# 🧾 โหลดไฟล์ .env (เฉพาะตอน dev - ถ้าไม่มี DATABASE_URL ใน environment)
# --------------------------------------------------
# ถ้ารันใน Container/Docker จะมี DATABASE_URL อยู่แล้ว ไม่ต้องโหลด .env
if not os.getenv("SKIP_ENV_FILE") and not os.getenv("DATABASE_URL"):
    env_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".env")
    if not os.path.exists(env_path):
        print("❌ .env not found at:", env_path)
    else:
        print("📂 ENV FOUND at:", env_path)
        load_dotenv(dotenv_path=env_path, override=False)
        env_data = dotenv_values(env_path)
        print("📄 .env content preview:", env_data)
else:
    print("✅ Skipping .env file (SKIP_ENV_FILE or DATABASE_URL is set)")

print("🔑 VAPID_PUBLIC_KEY:", os.getenv("VAPID_PUBLIC_KEY"))


def _configure_logging(app: Flask) -> None:
    log_level = os.getenv("LOG_LEVEL", "INFO").upper()
    app.logger.setLevel(log_level)
    formatter = logging.Formatter("[%(asctime)s] %(levelname)s [%(module_tag)s] %(message)s")

    log_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "logs")
    os.makedirs(log_dir, exist_ok=True)
    file_handler = RotatingFileHandler(
        os.path.join(log_dir, "app.log"), maxBytes=5 * 1024 * 1024, backupCount=5
    )
    file_handler.setFormatter(formatter)
    file_handler.setLevel(log_level)
    stream_handler = logging.StreamHandler()
    stream_handler.setFormatter(formatter)
    stream_handler.setLevel(log_level)

    class _ModuleContextFilter(logging.Filter):
        def __init__(self, default: str = "core"):
            super().__init__()
            self.default = default

        def filter(self, record: logging.LogRecord) -> bool:
            module_tag = getattr(record, "module_tag", None)
            if not module_tag and has_request_context():
                module_tag = getattr(g, "module_tag", None)
            record.module_tag = module_tag or self.default
            return True

    module_filter = _ModuleContextFilter()
    file_handler.addFilter(module_filter)
    stream_handler.addFilter(module_filter)

    # reset handlers to avoid duplicate logs when reloading in dev
    app.logger.handlers = [stream_handler, file_handler]
    app.logger.propagate = False


def _env_flag(name: str, default: bool = False) -> bool:
    value = os.getenv(name)
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


def _env_int(name: str, default: int, minimum: Optional[int] = None) -> int:
    value = os.getenv(name)
    if value is None or value == "":
        parsed = default
    else:
        try:
            parsed = int(value)
        except ValueError:
            parsed = default
    if minimum is not None and parsed < minimum:
        return minimum
    return parsed

# --------------------------------------------------
# 🧩 Custom Form สำหรับจัดการ User
# --------------------------------------------------
class UserForm(Form):
    employee_id = StringField("Employee ID")
    name = StringField("Name")
    email = StringField("Email")
    position = StringField("Position")
    department = StringField("Department")
    system_role = SelectField(
        "System Role",
        choices=[
            ("", "Unspecified"),
            ("requester", "Requester"),
            ("approver", "Approver"),
            ("reviewer", "Reviewer"),
        ],
    )
    must_change_password = BooleanField("Force password change on next login")
    password_hash = PasswordField("Password")
    role = SelectField(
        "Role",
        choices=[
            ("admin", "Admin"),
            ("user", "User"),
            ("requester", "Requester"),
            ("approver", "Approver"),
            ("chief", "Requester Chief"),
            ("manager", "Requester Manager"),
            ("qa", "QA Staff"),
            ("qa_staff", "QA Staff (Legacy)"),
            ("qa_head", "QA Head"),
            ("qa_mgr", "QA Manager"),
            ("qa_manager", "QA Manager (Legacy)"),
            ("qa_coordinator", "QA Coordinator"),
            ("qa_section_manager", "QA Section Manager"),
            ("qa_section_coordinator", "QA Section Coordinator"),
            ("operator", "Production Operator"),
            ("line_leader", "Line Leader"),
            ("store", "Store Team"),
            ("tp_line", "TP Line"),
            ("ifc_manager", "IFC Manager"),
            ("ifc_coordinator", "IFC Coordinator"),
            ("mfg1_manager", "MFG1 Manager"),
            ("mfg1_coordinator", "MFG1 Coordinator"),
            ("mfg2_manager", "MFG2 Manager"),
            ("mfg2_coordinator", "MFG2 Coordinator"),
            ("eng1_manager", "ENG1 Manager"),
            ("eng1_coordinator", "ENG1 Coordinator"),
            ("eng2_manager", "ENG2 Manager"),
            ("eng2_coordinator", "ENG2 Coordinator"),
            ("qe_manager", "QE Manager"),
            ("qe_coordinator", "QE Coordinator"),
            ("dev_manager", "DEV Manager"),
            ("dev_coordinator", "DEV Coordinator"),
            ("mca_manager", "MCA Manager"),
            ("mca_coordinator", "MCA Coordinator"),
            ("pos_manager", "POS Manager"),
            ("pos_coordinator", "POS Coordinator"),
            ("she_manager", "SHE Manager"),
            ("she_coordinator", "SHE Coordinator"),
        ],
    )
    signature_image = TextAreaField("Signature (Base64)")
    signature_upload = FileField("Upload Signature Image")
    clear_signature = BooleanField("Clear stored signature?")

# --------------------------------------------------
# 🔒 Secure Admin View
# --------------------------------------------------
class SecureModelView(ModelView):
    extra_css = ["/static/admin/custom.css"]
    can_view_details = True
    can_export = True
    create_modal = True
    edit_modal = True
    page_size = 20

    def __init__(self, model, session, **kwargs):
        kwargs.setdefault("menu_icon_type", "fa")
        super().__init__(model, session, **kwargs)

    def on_model_change(self, form, model, is_created):
        if hasattr(model, "password_hash"):
            password_field = getattr(form, "password_hash", None)
            if password_field and password_field.data:
                if not password_field.data.startswith("pbkdf2:"):
                    model.password_hash = generate_password_hash(password_field.data)
        if hasattr(model, "signature_image"):
            upload_field = getattr(form, "signature_upload", None)
            text_field = getattr(form, "signature_image", None)
            clear_field = getattr(form, "clear_signature", None)

            if clear_field and clear_field.data:
                model.signature_image = None

            uploaded = False
            if upload_field and isinstance(upload_field.data, FileStorage):
                file_storage = upload_field.data
                if file_storage and getattr(file_storage, "filename", ""):
                    file_bytes = file_storage.read()
                    if file_bytes:
                        mime = file_storage.mimetype or "image/png"
                        encoded = base64.b64encode(file_bytes).decode("utf-8")
                        model.signature_image = f"data:{mime};base64,{encoded}"
                        uploaded = True

            if text_field and text_field.data:
                cleaned = text_field.data.strip()
                if cleaned:
                    model.signature_image = cleaned
            elif (
                text_field
                and text_field.data in (None, "")
                and not uploaded
                and not (clear_field and clear_field.data)
            ):
                pass
            if getattr(model, "signature_image", None):
                model.signature_image = normalize_image_data_url(
                    model.signature_image,
                    max_width=600,
                    max_height=180,
                )

    def on_form_prefill(self, form, id):
        if hasattr(form, "password_hash"):
            form.password_hash.data = ""
        if hasattr(form, "signature_image"):
            form.signature_image.data = ""
        if hasattr(form, "signature_upload"):
            form.signature_upload.data = None
        if hasattr(form, "clear_signature"):
            form.clear_signature.data = False

    def is_accessible(self):
        try:
            return current_user.is_authenticated and current_user.role == "admin"
        except Exception:
            return True

    def inaccessible_callback(self, name, **kwargs):
        return redirect(url_for("auth.login"))


class NHKAdminIndexView(AdminIndexView):
    extra_css = ["/static/admin/custom.css"]


class UserAdmin(SecureModelView):
    form = UserForm
    column_list = (
        "employee_id",
        "name",
        "position",
        "department",
        "system_role",
        "must_change_password",
        "email",
        "role",
        "login_provider",
        "signature_image",
        "created_at",
    )
    column_searchable_list = (
        "employee_id",
        "name",
        "email",
        "role",
        "system_role",
        "department",
        "position",
    )
    column_filters = ("role", "system_role", "department", "login_provider")
    column_sortable_list = (
        "employee_id",
        "name",
        "position",
        "department",
        "system_role",
        "must_change_password",
        "email",
        "role",
        "login_provider",
        "created_at",
    )
    column_default_sort = ("name", False)
    column_details_exclude_list = ("password_hash",)
    form_columns = (
        "employee_id",
        "name",
        "position",
        "department",
        "system_role",
        "must_change_password",
        "email",
        "password_hash",
        "role",
        "signature_image",
        "signature_upload",
        "clear_signature",
    )
    form_widget_args = {
        "password_hash": {"placeholder": "Leave blank to keep the current password"},
        "signature_image": {
            "rows": 3,
            "placeholder": "Paste data URI (data:image/png;base64,...) or leave blank to keep existing signature",
        },
    }
    column_labels = {
        "employee_id": "Employee ID",
        "name": "Full Name",
        "position": "Position",
        "department": "Department",
        "system_role": "Role in System",
        "must_change_password": "Must Change Password",
        "email": "Email",
        "role": "Role",
        "login_provider": "Provider",
        "signature_image": "Signature",
        "created_at": "Created",
    }

    column_formatters = {
        "signature_image": lambda view, context, model, name: Markup(
            f"<img src='{model.signature_image}' style='max-width:180px; max-height:90px;' />"
        )
        if model.signature_image
        else "—",
        "created_at": lambda view, context, model, name: model.created_at.strftime(
            "%d %b %Y %H:%M"
        )
        if model.created_at
        else "—"
    }


class FlowAccessRuleAdmin(SecureModelView):
    column_list = (
        "flow_key",
        "user_id",
        "system_role",
        "can_view",
        "can_request",
        "can_approve",
        "responsibility",
        "active",
        "updated_at",
    )
    column_searchable_list = ("flow_key", "responsibility", "system_role")
    column_filters = ("flow_key", "system_role", "active", "can_request", "can_approve")
    column_sortable_list = ("flow_key", "user_id", "updated_at")
    form_columns = (
        "flow_key",
        "user_id",
        "system_role",
        "can_view",
        "can_request",
        "can_approve",
        "responsibility",
        "active",
    )

# --------------------------------------------------
# 🧠 Main Flask App
# --------------------------------------------------
def create_app():
    app = Flask(__name__)
    app.config["FLASK_ADMIN_SWATCH"] = "flatly"

    # ✅ โหลด SECRET_KEY จาก .env ก่อน (ถ้าไม่มีให้ใช้ค่ามาตรฐาน)
    app.config["SECRET_KEY"] = os.getenv("SECRET_KEY", "nhk-approval-system")

    # ✅ ให้ JWT ใช้ key เดียวกับ SECRET_KEY เพื่อป้องกัน verify failed
    app.config["JWT_SECRET_KEY"] = app.config["SECRET_KEY"]

    # 🔐 Azure AD / SSO settings
    app.config["AZURE_AD_TENANT_ID"] = os.getenv("AZURE_AD_TENANT_ID")
    app.config["AZURE_AD_CLIENT_ID"] = os.getenv("AZURE_AD_CLIENT_ID")
    allowed_domains = os.getenv("AZURE_AD_ALLOWED_DOMAINS", "")
    app.config["AZURE_AD_ALLOWED_DOMAINS"] = [
        domain.strip().lower()
        for domain in allowed_domains.split(",")
        if domain.strip()
    ]
    app.config["AZURE_AD_AUTO_PROVISION"] = _env_flag("AZURE_AD_AUTO_PROVISION", False)
    app.config["AZURE_AD_DEFAULT_ROLE"] = os.getenv("AZURE_AD_DEFAULT_ROLE", "user")
    app.config["FRONTEND_BASE_URL"] = os.getenv("FRONTEND_BASE_URL")
    app.config["FRONTEND_URL"] = os.getenv("FRONTEND_URL")
    app.config["PUBLIC_API_URL"] = os.getenv("PUBLIC_API_URL")

    # 🧱 ตั้งค่าฐานข้อมูล: โปรเจกต์นี้รองรับ PostgreSQL เท่านั้น
    db_uri = (os.getenv("DATABASE_URL") or "").strip()
    if not db_uri:
        raise RuntimeError(
            "DATABASE_URL is required. SQLite fallback has been removed from this project."
        )
    if db_uri.lower().startswith("sqlite:"):
        raise RuntimeError(
            "SQLite is no longer supported for this project. Please use a PostgreSQL DATABASE_URL."
        )
    app.config["SQLALCHEMY_DATABASE_URI"] = db_uri
    print(f"🔗 Database URI: {db_uri}")
    app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False
    app.config["SQLALCHEMY_ENGINE_OPTIONS"] = {
        "pool_size": _env_int("DB_POOL_SIZE", 4, minimum=1),
        "max_overflow": _env_int("DB_MAX_OVERFLOW", 4, minimum=0),
        "pool_timeout": _env_int("DB_POOL_TIMEOUT", 30, minimum=1),
        "pool_recycle": _env_int("DB_POOL_RECYCLE", 1800, minimum=0),
        "pool_pre_ping": _env_flag("DB_POOL_PRE_PING", True),
    }

    app.config["MAX_CONTENT_LENGTH"] = _env_int("MAX_CONTENT_LENGTH", 16, minimum=1) * 1024 * 1024

    # 🧩 สร้าง JWT หลังจากตั้งค่า SECRET_KEY เสร็จแล้ว
    jwt = JWTManager(app)

    # ✅ Email Config
    app.config["MAIL_SERVER"] = "smtp.gmail.com"
    app.config["MAIL_PORT"] = 587
    app.config["MAIL_USE_TLS"] = True
    app.config["MAIL_USERNAME"] = os.getenv("MAIL_USERNAME")
    app.config["MAIL_PASSWORD"] = os.getenv("MAIL_PASSWORD")
    app.config["MAIL_DEFAULT_SENDER"] = ("NHK Approval System", os.getenv("MAIL_USERNAME"))
    print("📧 MAIL CONFIG:", app.config["MAIL_USERNAME"], app.config["MAIL_PASSWORD"])

    mail.init_app(app)
    db.init_app(app)
    migrate = Migrate(app, db)

    redis_url = os.getenv("CELERY_BROKER_URL", "")
    if redis_url:
        app.config["CACHE_TYPE"] = "RedisCache"
        app.config["CACHE_REDIS_URL"] = redis_url
        app.config["CACHE_DEFAULT_TIMEOUT"] = 60
    else:
        app.config["CACHE_TYPE"] = "SimpleCache"
        app.config["CACHE_DEFAULT_TIMEOUT"] = 60
    cache.init_app(app)

    limiter_storage = redis_url if redis_url else "memory://"
    limiter._storage_uri = limiter_storage
    limiter.init_app(app)

    _configure_logging(app)
    init_observability(app)

    from utils.email_utils import init_mail  # ✅ เพิ่มบรรทัดนี้
    init_mail(app)  # ✅ เรียกใช้เพื่อเชื่อม Flask-Mail กับ app


    def _allowed_origin() -> Optional[str]:
        origin = request.headers.get("Origin")
        if not origin:
            return None
        configured = (os.getenv("FRONTEND_BASE_URL") or "").rstrip("/")
        frontend_dev_port = (os.getenv("FRONTEND_DEV_PORT") or "5173").strip()
        frontend_public_port = (os.getenv("FRONTEND_PUBLIC_PORT") or "4475").strip()
        gateway_http_port = (os.getenv("GATEWAY_HTTP_PORT") or "8582").strip()
        allowed_hosts = {
            f"http://localhost:{frontend_dev_port}",
            f"http://127.0.0.1:{frontend_dev_port}",
            f"http://localhost:{frontend_public_port}",
            f"http://127.0.0.1:{frontend_public_port}",
            f"http://localhost:{gateway_http_port}",
            f"http://127.0.0.1:{gateway_http_port}",
        }
        if configured:
            allowed_hosts.add(configured)
        localhost_prefixes = (
            "http://localhost:",
            "https://localhost:",
            "http://127.0.0.1:",
            "https://127.0.0.1:",
        )
        if (
            origin in allowed_hosts
            or origin.startswith("http://10.")
            or origin.startswith("https://10.")
            or origin.startswith("http://192.168.")
            or origin.startswith("https://192.168.")
            or origin.startswith("http://172.")
            or origin.startswith("https://172.")
            or any(origin.startswith(prefix) for prefix in localhost_prefixes)
        ):
            return origin
        return None

    @app.after_request
    def after_request(response):
        origin = _allowed_origin()
        if origin:
            response.headers["Access-Control-Allow-Origin"] = origin
        response.headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization"
        response.headers["Access-Control-Allow-Methods"] = "GET, POST, PUT, PATCH, DELETE, OPTIONS"
        response.headers["Access-Control-Allow-Credentials"] = "true"
        return response

    @app.before_request
    def handle_preflight():
        if request.method == "OPTIONS":
            response = make_response()
            origin = _allowed_origin()
            if origin:
                response.headers["Access-Control-Allow-Origin"] = origin
            response.headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization"
            response.headers["Access-Control-Allow-Methods"] = "GET, POST, PUT, PATCH, DELETE, OPTIONS"
            response.headers["Access-Control-Allow-Credentials"] = "true"
            return response

    @app.get("/uploads/<path:relative_path>")
    def serve_upload_file(relative_path: str):
        uploads_root = os.path.join(os.path.dirname(os.path.abspath(__file__)), "uploads")
        safe_root = os.path.abspath(uploads_root)
        candidate = os.path.abspath(os.path.join(safe_root, relative_path))
        if not candidate.startswith(safe_root):
            return {"error": "Invalid file path"}, 400
        if not os.path.isfile(candidate):
            return {"error": "File not found"}, 404
        directory, filename = os.path.split(candidate)
        return send_from_directory(directory, filename)

    with app.app_context():
        from models import (
            ImportCleanRoom,
            User,
            ImportPartDocument,
            ImportPartAction,
            ImportPartItem,
            MaterialFlowDocument,
            MaterialRequest,
            MaterialReturn,
            MaterialTransfer,
            MaterialFlowAction,
            PrototypeDocument,
            PrototypeCheckItem,
            PrototypeSignature,
            PrototypeAction,
            AdhesiveDeposit,
            AdhesiveFreezerStock,
            AdhesiveUsage,
            AdhesiveNozzleRecord,
            InternalChangeRequest,
            InternalChangeRelatedDocument,
            InternalChangeAttachment,
            InternalChangeApproval,
            InternalChangeFollowUp,
            MeasurementRequest,
            FlowAccessRule,
        )
        from routes.cleanroom import cleanroom_bp
        from routes.auth import auth_bp
        from routes.push import push_bp
        from routes.email_test import email_test_bp
        from routes.material import material_bp
        from routes.import_part import import_part_bp
        from routes.prototype import prototype_bp
        from routes.nozzle import nozzle_bp
        from routes.adhesive import adhesive_bp
        from routes.internal_change import internal_change_bp
        from routes.measurement import measurement_bp
        from routes.admin_logs import admin_logs_bp
        from routes.notifications import notifications_bp
        from routes.access import access_bp
        from routes.uploads import uploads_bp
        instrument_blueprint(auth_bp, "auth")
        instrument_blueprint(cleanroom_bp, "cleanroom")
        instrument_blueprint(material_bp, "material")
        instrument_blueprint(import_part_bp, "import_part")
        instrument_blueprint(prototype_bp, "prototype")
        instrument_blueprint(nozzle_bp, "nozzle")
        instrument_blueprint(adhesive_bp, "adhesive")
        instrument_blueprint(internal_change_bp, "internal_change")
        instrument_blueprint(measurement_bp, "measurement")
        instrument_blueprint(admin_logs_bp, "admin_logs")
        instrument_blueprint(push_bp, "push")
        instrument_blueprint(email_test_bp, "email_test")
        instrument_blueprint(notifications_bp, "notifications")
        instrument_blueprint(access_bp, "access")
        instrument_blueprint(uploads_bp, "uploads")

        app.register_blueprint(auth_bp, url_prefix="/api/auth")
        app.register_blueprint(cleanroom_bp, url_prefix="/api/cleanroom")
        app.register_blueprint(material_bp, url_prefix="/api/material")
        app.register_blueprint(import_part_bp, url_prefix="/api/import-part")
        app.register_blueprint(prototype_bp, url_prefix="/api/prototype")
        app.register_blueprint(nozzle_bp, url_prefix="/api/nozzles")
        app.register_blueprint(adhesive_bp, url_prefix="/api/adhesive")
        app.register_blueprint(internal_change_bp, url_prefix="/api/internal-change")
        app.register_blueprint(measurement_bp, url_prefix="/api/measurement")
        app.register_blueprint(admin_logs_bp)
        app.register_blueprint(push_bp)
        app.register_blueprint(email_test_bp)
        app.register_blueprint(notifications_bp)
        app.register_blueprint(access_bp, url_prefix="/api/access")
        app.register_blueprint(uploads_bp, url_prefix="/api/uploads")

        def _bootstrap_users_if_ready():
            if os.getenv("SKIP_DB_BOOTSTRAP") in ("1", "true", "TRUE", "True"):
                return

            try:
                inspector = inspect(db.engine)
                if not inspector.has_table("users"):
                    app.logger.info("Skipping user bootstrap because users table is not ready yet.")
                    return
            except SQLAlchemyError as exc:
                app.logger.warning("Unable to inspect database while bootstrapping users: %s", exc)
                return

            try:
                db.create_all()

                # ✅ Default Admin
                if not User.query.filter_by(email="admin@company.com").first():
                    admin_user = User(
                        name="Administrator",
                        email="admin@company.com",
                        password_hash=generate_password_hash("123456"),
                        role="admin",
                        created_at=datetime.utcnow(),
                    )
                    db.session.add(admin_user)
                    db.session.commit()
                    print("✅ Created default admin: admin@company.com / 123456")
            except SQLAlchemyError as exc:
                app.logger.warning("User bootstrap skipped due to database error: %s", exc)
                db.session.rollback()

        _bootstrap_users_if_ready()

        admin_kwargs = dict(name="NHK Admin Panel")
        if Bootstrap4Theme is not None:
            admin_kwargs["theme"] = Bootstrap4Theme()
        else:
            app.logger.warning(
                "Bootstrap4Theme unavailable - falling back to Flask-Admin default theme"
            )
        admin_panel = Admin(app, index_view=NHKAdminIndexView(), **admin_kwargs)
        view_definitions = [
            (UserAdmin, User, "Users", "Administration"),
            (SecureModelView, ImportCleanRoom, "Import Clean Room", "Imports"),
            (SecureModelView, ImportPartDocument, "Import Part Document", "Imports"),
            (SecureModelView, ImportPartItem, "Import Part Item", "Imports"),
            (SecureModelView, ImportPartAction, "Import Part Action", "Imports"),
            (
                SecureModelView,
                MaterialFlowDocument,
                "Material Flow Document",
                "Material Flow",
            ),
            (SecureModelView, MaterialRequest, "Material Request", "Material Flow"),
            (SecureModelView, MaterialReturn, "Material Return", "Material Flow"),
            (SecureModelView, MaterialTransfer, "Material Transfer", "Material Flow"),
            (SecureModelView, MaterialFlowAction, "Material Flow Action", "Material Flow"),
            (SecureModelView, PrototypeDocument, "Prototype Document", "Prototype"),
            (SecureModelView, PrototypeCheckItem, "Prototype Check Item", "Prototype"),
            (SecureModelView, PrototypeSignature, "Prototype Signature", "Prototype"),
            (SecureModelView, PrototypeAction, "Prototype Action", "Prototype"),
            (SecureModelView, AdhesiveDeposit, "Adhesive Deposit", "Adhesive"),
            (SecureModelView, AdhesiveFreezerStock, "Adhesive Freezer Stock", "Adhesive"),
            (SecureModelView, AdhesiveUsage, "Adhesive Usage", "Adhesive"),
            (
                SecureModelView,
                AdhesiveNozzleRecord,
                "Adhesive Nozzle Record",
                "Adhesive",
            ),
            (
                SecureModelView,
                MeasurementRequest,
                "Measurement Request",
                "Quality & Measurement",
            ),
            (
                SecureModelView,
                InternalChangeRequest,
                "Internal Change Request",
                "Internal Change",
            ),
            (
                SecureModelView,
                InternalChangeRelatedDocument,
                "Related Documents",
                "Internal Change",
            ),
            (
                SecureModelView,
                InternalChangeAttachment,
                "Attachments",
                "Internal Change",
            ),
            (
                SecureModelView,
                InternalChangeApproval,
                "Approvals",
                "Internal Change",
            ),
            (
                SecureModelView,
                InternalChangeFollowUp,
                "Follow Up",
                "Internal Change",
            ),
            (
                FlowAccessRuleAdmin,
                FlowAccessRule,
                "Flow Access Rules",
                "Administration",
            ),
        ]

        for view_class, model, label, category in view_definitions:
            admin_panel.add_view(
                view_class(
                    model,
                    db.session,
                    name=label,
                    category=category,
                )
            )

        admin_port = os.getenv("FLASK_RUN_PORT", os.getenv("PORT", "5001"))
        print(f"✅ Flask-Admin ready at: http://localhost:{admin_port}/admin")

    @app.cli.command("seed_icr_demo")
    def seed_icr_demo():
        """Seed example Internal Change Requests for UAT/testing."""
        from utils.seed_internal_change import seed_internal_change_demo

        with app.app_context():
            created = seed_internal_change_demo()
            print(f"Created {created} demo Internal Change Request records.")

    return app


app = create_app()
if __name__ == "__main__":
    default_port = int(os.getenv("FLASK_RUN_PORT", os.getenv("PORT", "5001")))
    app.run(host="0.0.0.0", port=default_port, debug=True)
