import psycopg2
import sys

try:
    connection = psycopg2.connect(
        host="127.0.0.1",
        port=5432,
        database="nhk_approval",
        user="nhk",
        password="nhkpass",
        connect_timeout=5
    )
    cursor = connection.cursor()
    cursor.execute("SELECT version();")
    version = cursor.fetchone()
    print(f"✅ Successfully connected to PostgreSQL!")
    print(f"📊 Database version: {version[0]}")
    cursor.close()
    connection.close()
    sys.exit(0)
except Exception as e:
    print(f"❌ Connection failed: {e}")
    sys.exit(1)
