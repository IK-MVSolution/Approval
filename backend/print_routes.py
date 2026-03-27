
import sys
import os
from flask import Flask
from dotenv import load_dotenv

sys.path.append(os.path.dirname(os.path.abspath(__file__)))

from app import create_app

app = create_app()

def print_routes():
    with open("routes.txt", "w", encoding="utf-8") as f:
        f.write("--- Registered Routes ---\n")
        for rule in app.url_map.iter_rules():
            f.write(f"{rule.endpoint}: {rule.rule}\n")

if __name__ == "__main__":
    print_routes()
