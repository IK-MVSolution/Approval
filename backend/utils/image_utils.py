from __future__ import annotations

import base64
import io
import mimetypes
import os
import uuid
from datetime import datetime
from typing import Optional

from PIL import Image, ImageOps

_SUPPORTED_MIMES = {
    "image/png": "PNG",
    "image/jpeg": "JPEG",
    "image/jpg": "JPEG",
}
_EXT_BY_MIME = {
    "image/png": "png",
    "image/jpeg": "jpg",
    "image/jpg": "jpg",
}
_DEFAULT_EXT = "bin"


def _uploads_root() -> str:
    backend_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    return os.path.join(backend_root, "uploads")


def _new_upload_file_path(mime: str) -> tuple[str, str]:
    uploads_root = _uploads_root()
    now = datetime.utcnow()
    relative_dir = os.path.join("media", now.strftime("%Y"), now.strftime("%m"), now.strftime("%d"))
    target_dir = os.path.join(uploads_root, relative_dir)
    os.makedirs(target_dir, exist_ok=True)

    ext = _EXT_BY_MIME.get(mime)
    if not ext:
        guessed = mimetypes.guess_extension(mime or "")
        ext = (guessed or f".{_DEFAULT_EXT}").lstrip(".")
    filename = f"{uuid.uuid4().hex}.{ext}"
    full_path = os.path.join(target_dir, filename)
    relative_path = os.path.join(relative_dir, filename).replace("\\", "/")
    return full_path, f"/uploads/{relative_path}"


def _save_processed_image(image: Image.Image, mime: str, fmt: str, jpeg_quality: int) -> Optional[str]:
    try:
        full_path, public_path = _new_upload_file_path(mime)

        if fmt == "JPEG":
            if image.mode in ("RGBA", "LA") or (image.mode == "P" and "transparency" in image.info):
                background = Image.new("RGB", image.size, (255, 255, 255))
                background.paste(image.convert("RGBA"), mask=image.convert("RGBA").split()[-1])
                image = background
            else:
                image = image.convert("RGB")
            image.save(full_path, format=fmt, quality=jpeg_quality, optimize=True, progressive=True)
        else:
            image.save(full_path, format=fmt, optimize=True, compress_level=9)

        return public_path
    except Exception:
        return None


def _save_raw_bytes(raw: bytes, mime: str) -> Optional[str]:
    try:
        full_path, public_path = _new_upload_file_path(mime)
        with open(full_path, "wb") as file_handle:
            file_handle.write(raw)
        return public_path
    except Exception:
        return None


def _parse_data_url(data_url: str) -> tuple[Optional[str], Optional[bytes]]:
    try:
        header, payload = data_url.split(",", 1)
    except ValueError:
        return None, None
    if not header.startswith("data:"):
        return None, None
    mime_part = header[5:].split(";")[0].strip().lower() or "application/octet-stream"
    is_base64 = ";base64" in header.lower()
    if not is_base64:
        return None, None
    try:
        raw = base64.b64decode(payload)
    except Exception:
        return None, None
    return mime_part, raw


def normalize_image_data_url(
    data_url: Optional[str],
    max_width: Optional[int] = None,
    max_height: Optional[int] = None,
    jpeg_quality: int = 82,
) -> Optional[str]:
    if not data_url or not isinstance(data_url, str):
        return data_url
    if not data_url.startswith("data:"):
        return data_url

    mime, raw = _parse_data_url(data_url)
    if not mime or raw is None:
        return data_url

    fmt = _SUPPORTED_MIMES.get(mime)
    if not fmt:
        saved_path = _save_raw_bytes(raw, mime)
        return saved_path or data_url

    try:
        image = Image.open(io.BytesIO(raw))
    except Exception:
        saved_path = _save_raw_bytes(raw, mime)
        return saved_path or data_url

    image = ImageOps.exif_transpose(image)
    width, height = image.size
    target_width = max_width or width
    target_height = max_height or height
    scale = min(1.0, target_width / width, target_height / height)
    if scale < 1.0:
        new_size = (max(1, int(width * scale)), max(1, int(height * scale)))
        image = image.resize(new_size, Image.LANCZOS)

    saved_path = _save_processed_image(image, mime, fmt, jpeg_quality)
    if saved_path:
        return saved_path
    return data_url


def store_upload_bytes(
    raw: bytes,
    mime: Optional[str] = None,
    max_width: Optional[int] = None,
    max_height: Optional[int] = None,
    jpeg_quality: int = 82,
) -> Optional[str]:
    if raw is None:
        return None

    mime_norm = (mime or "application/octet-stream").strip().lower()
    fmt = _SUPPORTED_MIMES.get(mime_norm)
    if not fmt:
        return _save_raw_bytes(raw, mime_norm)

    try:
        image = Image.open(io.BytesIO(raw))
    except Exception:
        return _save_raw_bytes(raw, mime_norm)

    image = ImageOps.exif_transpose(image)
    width, height = image.size
    target_width = max_width or width
    target_height = max_height or height
    scale = min(1.0, target_width / width, target_height / height)
    if scale < 1.0:
        new_size = (max(1, int(width * scale)), max(1, int(height * scale)))
        image = image.resize(new_size, Image.LANCZOS)

    saved_path = _save_processed_image(image, mime_norm, fmt, jpeg_quality)
    if saved_path:
        return saved_path
    return _save_raw_bytes(raw, mime_norm)
