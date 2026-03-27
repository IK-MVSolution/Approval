from app import app, db
from models import User
from werkzeug.security import generate_password_hash
from datetime import datetime

with app.app_context():
    # ลบ user เดิมทั้งหมด
    User.query.delete()
    db.session.commit()

    # สร้าง admin ใหม่
    admin = User(
        name="Administrator",
        email="admin@company.com",
        password_hash=generate_password_hash("123456"),
        role="admin",
        created_at=datetime.utcnow(),
    )

    db.session.add(admin)
    db.session.commit()
    print("✅ Reset admin complete (admin@company.com / 123456)")
