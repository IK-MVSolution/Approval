from __future__ import annotations

import time
from typing import Dict

from flask import Blueprint, Response, g, request
from prometheus_client import CONTENT_TYPE_LATEST, Counter, Gauge, Histogram, generate_latest


_request_counters: Dict[str, Counter] = {}
_latency_histograms: Dict[str, Histogram] = {}
_error_counters: Dict[str, Counter] = {}
_inflight_gauges: Dict[str, Gauge] = {}
_health_gauges: Dict[str, Gauge] = {}
_health_failure_counters: Dict[str, Counter] = {}
_queue_gauges: Dict[str, Gauge] = {}


def _safe_module_name(module_name: str) -> str:
    return module_name.lower().replace("-", "_").replace(" ", "_")


def _request_counter(module_name: str) -> Counter:
    key = _safe_module_name(module_name)
    metric_name = f"{key}_requests_total"
    if metric_name not in _request_counters:
        _request_counters[metric_name] = Counter(
            metric_name,
            f"Total HTTP requests served by the {module_name} module",
            ("endpoint", "method", "status"),
        )
    return _request_counters[metric_name]


def _latency_histogram(module_name: str) -> Histogram:
    key = _safe_module_name(module_name)
    metric_name = f"{key}_request_latency_seconds"
    if metric_name not in _latency_histograms:
        _latency_histograms[metric_name] = Histogram(
            metric_name,
            f"Request latency for the {module_name} module",
            ("endpoint",),
            buckets=(0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10),
        )
    return _latency_histograms[metric_name]


def _error_counter(module_name: str) -> Counter:
    key = _safe_module_name(module_name)
    metric_name = f"{key}_errors_total"
    if metric_name not in _error_counters:
        _error_counters[metric_name] = Counter(
            metric_name,
            f"Unhandled exceptions or 5xx responses in the {module_name} module",
            ("endpoint",),
        )
    return _error_counters[metric_name]


def _inflight_gauge(module_name: str) -> Gauge:
    key = _safe_module_name(module_name)
    metric_name = f"{key}_requests_in_progress"
    if metric_name not in _inflight_gauges:
        _inflight_gauges[metric_name] = Gauge(
            metric_name,
            f"Ongoing HTTP requests for the {module_name} module",
        )
    return _inflight_gauges[metric_name]


def _health_gauge(module_name: str) -> Gauge:
    key = _safe_module_name(module_name)
    metric_name = f"{key}_health_status"
    if metric_name not in _health_gauges:
        _health_gauges[metric_name] = Gauge(
            metric_name,
            f"Health status (1 ok / 0 error) for the {module_name} module",
        )
    return _health_gauges[metric_name]


def _health_failure_counter(module_name: str) -> Counter:
    key = _safe_module_name(module_name)
    metric_name = f"{key}_health_failures_total"
    if metric_name not in _health_failure_counters:
        _health_failure_counters[metric_name] = Counter(
            metric_name,
            f"Total health check failures for the {module_name} module",
        )
    return _health_failure_counters[metric_name]


def _queue_gauge(module_name: str) -> Gauge:
    key = _safe_module_name(module_name)
    metric_name = f"{key}_queue_backlog"
    if metric_name not in _queue_gauges:
        _queue_gauges[metric_name] = Gauge(
            metric_name,
            f"Pending queue/backlog size reported by the {module_name} module",
        )
    return _queue_gauges[metric_name]


def _resolve_endpoint() -> str:
    endpoint = request.endpoint or "unknown"
    if endpoint and "." in endpoint:
        endpoint = endpoint.split(".", 1)[1]
    return endpoint or "unknown"


def init_observability(app) -> None:
    if getattr(app, "_observability_initialized", False):
        return
    app._observability_initialized = True  # type: ignore[attr-defined]

    @app.get("/metrics")
    def metrics() -> Response:
        payload = generate_latest()
        return Response(payload, mimetype=CONTENT_TYPE_LATEST)


def instrument_blueprint(blueprint: Blueprint, module_name: str) -> None:
    if getattr(blueprint, "_observability_enabled", False):
        return

    req_counter = _request_counter(module_name)
    latency_hist = _latency_histogram(module_name)
    err_counter = _error_counter(module_name)
    inflight = _inflight_gauge(module_name)

    blueprint._observability_enabled = True  # type: ignore[attr-defined]

    @blueprint.before_request
    def _start_observation():
        g.module_tag = module_name
        g._module_observer = module_name
        g._module_started = time.perf_counter()
        g._module_inflight_recorded = True
        inflight.inc()

    @blueprint.after_request
    def _finish_observation(response):
        endpoint = _resolve_endpoint()
        status_code = getattr(response, "status_code", 0)
        req_counter.labels(endpoint, request.method, str(status_code)).inc()
        started = getattr(g, "_module_started", None)
        if isinstance(started, (int, float)):
            latency_hist.labels(endpoint).observe(max(time.perf_counter() - started, 0))
        if getattr(g, "_module_inflight_recorded", False):
            inflight.dec()
            g._module_inflight_recorded = False
        return response

    @blueprint.teardown_request
    def _teardown_observation(error):
        if getattr(g, "_module_inflight_recorded", False):
            inflight.dec()
            g._module_inflight_recorded = False
        if error:
            endpoint = _resolve_endpoint()
            err_counter.labels(endpoint).inc()


def report_health_status(module_name: str, healthy: bool, backlog: int | float | None = None) -> None:
    gauge = _health_gauge(module_name)
    gauge.set(1 if healthy else 0)
    if not healthy:
        _health_failure_counter(module_name).inc()
    if backlog is not None:
        record_queue_depth(module_name, backlog)


def record_queue_depth(module_name: str, depth: int | float) -> None:
    gauge = _queue_gauge(module_name)
    safe_value = max(float(depth), 0.0)
    gauge.set(safe_value)
