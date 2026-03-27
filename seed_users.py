import os
import sys
from datetime import datetime
from werkzeug.security import generate_password_hash

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
BACKEND_DIR = os.path.join(BASE_DIR, "backend")
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from app import create_app  # type: ignore
from models import db, User

app = create_app()

def ensure_user(name, email, role, password="123456"):
    if User.query.filter_by(email=email).first():
        return False
    user = User(
        name=name,
        email=email,
        role=role,
        password_hash=generate_password_hash(password),
        created_at=datetime.utcnow(),
    )
    db.session.add(user)
    return True

users = [
    ("Administrator", "admin@company.com", "admin"),
    ("QA Staff", "qa@company.com", "qa"),
    ("QA Manager", "qamgr@company.com", "qa_mgr"),
    ("QA Head", "qahead@company.com", "qa_head"),
    ("Approver", "approver@company.com", "approver"),
    ("Requester", "requester@company.com", "requester"),
    ("Store", "store@company.com", "store"),
    ("TP Line", "tp@company.com", "tp_line"),
    ("Cleanroom Chief", "chief@company.com", "chief"),
    ("Production Manager", "manager@company.com", "manager"),
    ("Related Manager", "related@company.com", "related_manager"),
    ("CQE", "cqe@company.com", "cqe"),
    ("CQE Chief", "cqe.chief@company.com", "cqe_chief"),
    ("CQE Manager", "cqe.manager@company.com", "cqe_manager"),
    ("Factory GM", "fgm@company.com", "fgm"),
    ("Vice President", "vp@company.com", "vp"),
    ("JHNK", "jnhk@company.com", "jnhk"),
    ("Test User A", "test.user.a@company.com", "requester"),
    ("Test User B", "test.user.b@company.com", "requester"),
    ("Test User C", "test.user.c@company.com", "requester"),
    ("Test User D", "test.user.d@company.com", "requester"),
    ("Test User E", "test.user.e@company.com", "requester"),
    ("Store Leader", "store.lead@company.com", "store"),
    ("TP Leader", "tp.lead@company.com", "tp_line"),
    ("WSU", "wsu@company.com", "requester"),
    # Prototype Flow signers (manager + coordinator per section)
    ("MFG1 Manager", "mfg1.manager@company.com", "mfg1_manager"),
    ("MFG1 Coordinator", "mfg1.coord@company.com", "mfg1_coordinator"),
    ("MFG2 Manager", "mfg2.manager@company.com", "mfg2_manager"),
    ("MFG2 Coordinator", "mfg2.coord@company.com", "mfg2_coordinator"),
    ("ENG1 Manager", "eng1.manager@company.com", "eng1_manager"),
    ("ENG1 Coordinator", "eng1.coord@company.com", "eng1_coordinator"),
    ("ENG2 Manager", "eng2.manager@company.com", "eng2_manager"),
    ("ENG2 Coordinator", "eng2.coord@company.com", "eng2_coordinator"),
    ("QA Section Manager", "qa.section.manager@company.com", "qa_section_manager"),
    ("QA Section Coordinator", "qa.section.coord@company.com", "qa_section_coordinator"),
    ("QE Manager", "qe.manager@company.com", "qe_manager"),
    ("QE Coordinator", "qe.coord@company.com", "qe_coordinator"),
    ("DEV Manager", "dev.manager@company.com", "dev_manager"),
    ("DEV Coordinator", "dev.coord@company.com", "dev_coordinator"),
    ("MCA Manager", "mca.manager@company.com", "mca_manager"),
    ("MCA Coordinator", "mca.coord@company.com", "mca_coordinator"),
    ("POS Manager", "pos.manager@company.com", "pos_manager"),
    ("POS Coordinator", "pos.coord@company.com", "pos_coordinator"),
    ("SHE Manager", "she.manager@company.com", "she_manager"),
    ("SHE Coordinator", "she.coord@company.com", "she_coordinator"),
    ("IFC Manager", "ifc.manager@company.com", "ifc_manager"),
    ("IFC Coordinator", "ifc.coord@company.com", "ifc_coordinator"),
]

with app.app_context():
    created = []
    for name, email, role in users:
        if ensure_user(name, email, role):
            created.append(email)
    if created:
        db.session.commit()
        print("Created:", ", ".join(created))
    else:
        print("No new users created (all already existed)")
