import mimetypes

from flask import Blueprint, jsonify, request
from werkzeug.utils import secure_filename

from routes.auth import token_required
from utils.image_utils import normalize_image_data_url, store_upload_bytes

uploads_bp = Blueprint("uploads", __name__)

DEFAULT_MAX_IMAGE_DIMENSION = 1600
MAX_UPLOAD_BYTES = 10 * 1024 * 1024
MAX_ATTACHMENT_FILE_TYPE_LENGTH = 50


def _parse_positive_int(raw_value, default_value):
    if raw_value in (None, ""):
        return default_value
    try:
        value = int(raw_value)
    except (TypeError, ValueError):
        return default_value
    return value if value > 0 else default_value


def _normalize_file_type(raw_value):
    file_type = (raw_value or "").strip().lower() or "application/octet-stream"
    return file_type[:MAX_ATTACHMENT_FILE_TYPE_LENGTH]


@uploads_bp.post("")
@token_required
def upload_file(current_user):
    if request.files:
        file_storage = request.files.get("file")
        if not file_storage or not getattr(file_storage, "filename", ""):
            return jsonify({"error": "file is required"}), 400

        original_name = secure_filename(file_storage.filename) or "upload.bin"
        raw = file_storage.read()
        if not raw:
            return jsonify({"error": "file is empty"}), 400
        if len(raw) > MAX_UPLOAD_BYTES:
            return jsonify({"error": "file is too large (max 10MB)"}), 400

        mime = _normalize_file_type(file_storage.mimetype)
        if not mime:
            guessed, _ = mimetypes.guess_type(original_name)
            mime = (guessed or "application/octet-stream").lower()

        max_width = _parse_positive_int(request.form.get("maxWidth"), DEFAULT_MAX_IMAGE_DIMENSION)
        max_height = _parse_positive_int(request.form.get("maxHeight"), DEFAULT_MAX_IMAGE_DIMENSION)
        saved_path = store_upload_bytes(
            raw,
            mime=mime,
            max_width=max_width,
            max_height=max_height,
        )
        if not saved_path:
            return jsonify({"error": "unable to store file"}), 500

        return (
            jsonify(
                {
                    "fileName": original_name,
                    "fileType": mime,
                    "filePath": saved_path,
                }
            ),
            201,
        )

    data = request.get_json(silent=True) or {}
    data_url = data.get("dataUrl")
    if not isinstance(data_url, str) or not data_url.startswith("data:"):
        return jsonify({"error": "Provide multipart field 'file' or JSON field 'dataUrl'"}), 400

    max_width = _parse_positive_int(data.get("maxWidth"), DEFAULT_MAX_IMAGE_DIMENSION)
    max_height = _parse_positive_int(data.get("maxHeight"), DEFAULT_MAX_IMAGE_DIMENSION)
    file_path = normalize_image_data_url(
        data_url,
        max_width=max_width,
        max_height=max_height,
    )
    if not isinstance(file_path, str) or not file_path.startswith("/uploads/"):
        return jsonify({"error": "unable to convert dataUrl"}), 500

    file_name = secure_filename((data.get("fileName") or "").strip()) or "upload"
    file_type = _normalize_file_type(data.get("fileType"))
    return jsonify({"fileName": file_name, "fileType": file_type, "filePath": file_path}), 201
