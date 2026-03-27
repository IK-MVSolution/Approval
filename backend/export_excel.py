from flask import Flask, request, send_file, jsonify
from flask_cors import CORS
from openpyxl import load_workbook
from openpyxl.drawing.image import Image as XLImage
from io import BytesIO
import base64, datetime, os, json

app = Flask(__name__)
CORS(app)

# 🔹 Path ของเทมเพลต Excel (อิ๊คใช้ไฟล์ cleanroom import1.xlsx)
TEMPLATE_PATH = os.path.join(os.path.dirname(__file__), "cleanroom import1.xlsx")

# 🔹 Path สำหรับเก็บเลข Document ล่าสุด
COUNTER_PATH = os.path.join(os.path.dirname(__file__), "doc_counter.json")


# 🧩 1️⃣ Auto Generate Document No. (ต่อเนื่อง)
@app.route("/api/cleanroom/next-docno", methods=["GET"])
def next_docno():
    try:
        # 🔸 ถ้ามีไฟล์อยู่แล้วให้อ่านเลขล่าสุด
        if os.path.exists(COUNTER_PATH):
            with open(COUNTER_PATH, "r", encoding="utf-8") as f:
                data = json.load(f)
                last_no = data.get("last_no", 0)
        else:
            last_no = 0

        # 🔸 เพิ่มเลขใหม่
        new_no = last_no + 1
        doc_no = f"DOC-{new_no:04d}"

        # 🔸 เขียนเลขใหม่กลับเข้าไฟล์
        with open(COUNTER_PATH, "w", encoding="utf-8") as f:
            json.dump({"last_no": new_no}, f, ensure_ascii=False, indent=2)

        print(f"📄 Generated new Document No: {doc_no}")
        return jsonify({"doc_no": doc_no})
    except Exception as e:
        print("❌ Error next_docno:", e)
        return jsonify({"error": str(e)}), 500


# 🧩 Helper: หา anchor ของ cell ถ้าอยู่ใน merged range
def get_anchor_cell(ws, cell_ref):
    for merged in ws.merged_cells.ranges:
        if cell_ref in merged:
            return ws.cell(row=merged.min_row, column=merged.min_col)
    return ws[cell_ref]


# 🧩 Helper: เขียนค่าแบบปลอดภัย (auto-detect merge)
def safe_set_value(ws, cell_ref, value):
    try:
        anchor = get_anchor_cell(ws, cell_ref)
        anchor.value = value
        print(f"✅ Write {cell_ref} → {anchor.coordinate}: {value}")
    except Exception as e:
        print(f"⚠️ Cannot write {cell_ref}: {e}")


# 🧩 Helper: แทรกรูปจาก Base64
def add_image_to_cell(ws, base64_str, cell, w=120, h=50):
    if not base64_str or not base64_str.startswith("data:image/"):
        return
    try:
        header, b64data = base64_str.split(",", 1)
        img_bytes = base64.b64decode(b64data)
        image = XLImage(BytesIO(img_bytes))
        image.width, image.height = w, h
        ws.add_image(image, cell)
        print(f"🖼️ Added image at {cell}")
    except Exception as e:
        print(f"⚠️ add_image_to_cell failed at {cell}: {e}")


# 🧩 2️⃣ Export Template to Excel
@app.route("/api/cleanroom/export-template", methods=["POST"])
def export_template():
    try:
        data = request.get_json()
        print("\n🟢 Export started")
        print(f"Template: {TEMPLATE_PATH}")

        if not os.path.exists(TEMPLATE_PATH):
            return jsonify({"error": "Template file not found"}), 404

        wb = load_workbook(TEMPLATE_PATH)

        # 🔸 ตรวจชื่อชีต ถ้ามี "CleanRoom Form" ให้ใช้
        ws = wb.active
        if "CleanRoom Form" in wb.sheetnames:
            ws = wb["CleanRoom Form"]
            print("📄 Using sheet: CleanRoom Form")
        else:
            print(f"⚠️ Using active sheet: {ws.title}")

        # ─────────────────────────────
        # 🔹 เขียนข้อมูลลง Template
        # ─────────────────────────────
        safe_set_value(ws, "C3", data.get("issue_date", ""))
        safe_set_value(ws, "H3", data.get("doc_no", ""))
        safe_set_value(ws, "C4", data.get("part_name", ""))
        safe_set_value(ws, "A6", data.get("part_detail", ""))
        safe_set_value(ws, "A8", data.get("reason", ""))
        safe_set_value(ws, "A10", data.get("location", ""))
        safe_set_value(ws, "C11", data.get("import_date", ""))

        has_lab = data.get("has_msds_or_lab", "")
        if has_lab == "มี":
            safe_set_value(ws, "I11", "✓")
        elif has_lab == "ไม่มี":
            safe_set_value(ws, "L11", "✓")

        safe_set_value(ws, "L12", data.get("need_inform_customer", ""))

        add_image_to_cell(ws, data.get("sign_requester"), "A19", 140, 60)
        add_image_to_cell(ws, data.get("sign_chief"), "E19", 140, 60)
        add_image_to_cell(ws, data.get("sign_mgr"), "I19", 140, 60)

        qa_result = data.get("qa_result", "")
        if qa_result == "ผ่าน":
            safe_set_value(ws, "G34", "✓")
        elif qa_result == "ไม่ผ่าน":
            safe_set_value(ws, "H34", "✓")

        safe_set_value(ws, "A36", data.get("qa_comment", ""))
        safe_set_value(ws, "D40", data.get("qa_mgr_approved", ""))
        safe_set_value(ws, "G40", data.get("qa_mgr_comment", ""))
        add_image_to_cell(ws, data.get("sign_qa_mgr"), "I40", 140, 60)

        safe_set_value(ws, "A15", datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S"))

        # ─────────────────────────────
        # 💾 Export Excel
        # ─────────────────────────────
        output = BytesIO()
        wb.save(output)
        output.seek(0)
        filename = f"cleanroom_{data.get('doc_no','draft')}.xlsx"
        print(f"✅ Saved Excel ({len(output.getvalue())} bytes)\n")

        return send_file(
            output,
            as_attachment=True,
            download_name=filename,
            mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        )

    except Exception as e:
        print(f"❌ ERROR export_excel: {e}")
        return jsonify({"error": str(e)}), 500


# 🧩 Run Flask Server
if __name__ == "__main__":
    app.run(port=5000, debug=True)
