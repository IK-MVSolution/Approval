import multiprocessing
import os


def _env_int(name):
    value = os.getenv(name)
    if value is None or value == "":
        return None
    try:
        return int(value)
    except ValueError:
        return None


def _env_str(name):
    value = os.getenv(name)
    if value is None or value == "":
        return None
    return value


def _cpu_count():
    try:
        return multiprocessing.cpu_count()
    except NotImplementedError:
        return 1


def _default_worker_class():
    return "gthread"


def _default_threads():
    return 8


def _default_workers(worker_class):
    cpu = _cpu_count()
    if worker_class == "gthread":
        return max(4, min(cpu * 2, 8))
    return (cpu * 2) + 1


worker_class = _env_str("GUNICORN_WORKER_CLASS") or _default_worker_class()

threads_env = _env_int("GUNICORN_THREADS")
threads = threads_env if threads_env and threads_env > 0 else _default_threads()

workers_env = _env_int("GUNICORN_WORKERS")
workers = workers_env if workers_env and workers_env > 0 else _default_workers(
    worker_class
)

timeout = _env_int("GUNICORN_TIMEOUT") or 60
keepalive = _env_int("GUNICORN_KEEPALIVE") or 5
max_requests = _env_int("GUNICORN_MAX_REQUESTS") or 1000
max_requests_jitter = _env_int("GUNICORN_MAX_REQUESTS_JITTER") or 50
graceful_timeout = _env_int("GUNICORN_GRACEFUL_TIMEOUT") or 30
