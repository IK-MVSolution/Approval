
import sys
import os
from flask import Flask
from dotenv import load_dotenv

sys.path.append(os.path.dirname(os.path.abspath(__file__)))

from extensions import db
from models import ImportPartDocument, ImportCleanRoom

app = Flask(__name__)
load_dotenv()
app.config["SQLALCHEMY_DATABASE_URI"] = os.getenv(
    "DATABASE_URL", "postgresql://nhk:nhkpass@localhost:5433/nhk_approval"
)
app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False
db.init_app(app)

def check_counts():
    with app.app_context():
        part_count = ImportPartDocument.query.count()
        cleanroom_count = ImportCleanRoom.query.count()
        
        print(f"ImportPartDocument count: {part_count}")
        print(f"ImportCleanRoom count: {cleanroom_count}")

if __name__ == "__main__":
    check_counts()
