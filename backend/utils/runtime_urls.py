import os


def _is_default_port(scheme: str, port: str) -> bool:
    return (scheme == "http" and port == "80") or (scheme == "https" and port == "443")


def default_frontend_base_url() -> str:
    scheme = (os.getenv("APP_SCHEME") or "http").strip().lower()
    if scheme not in {"http", "https"}:
        scheme = "http"

    host = (os.getenv("APP_HOST") or "localhost").strip() or "localhost"

    if scheme == "https":
        port = (os.getenv("GATEWAY_HTTPS_PORT") or "").strip()
    else:
        port = (os.getenv("GATEWAY_HTTP_PORT") or "").strip()
    if not port:
        port = (os.getenv("FRONTEND_PUBLIC_PORT") or "5173").strip()

    if _is_default_port(scheme, port):
        return f"{scheme}://{host}"
    return f"{scheme}://{host}:{port}"
