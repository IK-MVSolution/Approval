from flask import Blueprint, jsonify, request, current_app
from flask_mail import Message

email_test_bp = Blueprint("email_test_bp", __name__)

@email_test_bp.route("/api/email/test", methods=["POST"])
def send_test_email():
    try:
        to_email = request.args.get("to") or "admin@company.com"
        subject = "NHK Test Email"
        body = "This is a test email from NHK Approval System."

        mail = current_app.extensions.get("mail")
        if not mail:
            return jsonify({"error": "❌ Mail extension not initialized"}), 500

        msg = Message(subject=subject, recipients=[to_email])
        msg.body = body
        mail.send(msg)

        return jsonify({"message": f"✅ Email sent successfully to {to_email}"})
    except Exception as e:
        return jsonify({"error": str(e)}), 500
