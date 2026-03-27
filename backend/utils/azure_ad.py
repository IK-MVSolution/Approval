"""
Helpers for validating Azure AD ID tokens so the backend can issue its own session.
"""
from __future__ import annotations

import time
from typing import Any, Dict

import jwt
import requests
from jwt import PyJWKClient, PyJWKClientError


class AzureADValidationError(Exception):
    """Raised when the provided Microsoft token cannot be trusted."""


_OPENID_CACHE: dict[str, tuple[float, Dict[str, Any]]] = {}
_JWKS_CLIENT_CACHE: dict[str, tuple[float, PyJWKClient]] = {}
_OPENID_TTL = 24 * 60 * 60  # 24 hours
_JWKS_TTL = 60 * 60  # 1 hour


def _get_openid_config(tenant_id: str) -> Dict[str, Any]:
    now = time.time()
    cached = _OPENID_CACHE.get(tenant_id)
    if cached and cached[0] > now:
        return cached[1]

    url = f"https://login.microsoftonline.com/{tenant_id}/v2.0/.well-known/openid-configuration"
    try:
        response = requests.get(url, timeout=5)
        response.raise_for_status()
    except requests.RequestException as exc:
        raise AzureADValidationError(f"Failed to fetch Azure AD config: {exc}") from exc

    data = response.json()
    _OPENID_CACHE[tenant_id] = (now + _OPENID_TTL, data)
    return data


def _get_jwks_client(tenant_id: str) -> PyJWKClient:
    config = _get_openid_config(tenant_id)
    jwks_uri = config.get("jwks_uri")
    if not jwks_uri:
        raise AzureADValidationError("Azure AD config missing jwks_uri")

    now = time.time()
    cached = _JWKS_CLIENT_CACHE.get(jwks_uri)
    if cached and cached[0] > now:
        return cached[1]

    client = PyJWKClient(jwks_uri)
    _JWKS_CLIENT_CACHE[jwks_uri] = (now + _JWKS_TTL, client)
    return client


def _expected_issuer(tenant_id: str) -> str:
    return f"https://login.microsoftonline.com/{tenant_id}/v2.0"


def validate_azure_ad_token(*, id_token: str, tenant_id: str, client_id: str) -> Dict[str, Any]:
    """
    Validate the Microsoft-issued ID token and return the decoded claims.
    """
    if not id_token:
        raise AzureADValidationError("ID token is required")
    if not tenant_id or not client_id:
        raise AzureADValidationError("Azure AD is not configured")

    try:
        jwks_client = _get_jwks_client(tenant_id)
        signing_key = jwks_client.get_signing_key_from_jwt(id_token)
    except (PyJWKClientError, AzureADValidationError) as exc:
        raise AzureADValidationError(f"Unable to download signing keys: {exc}") from exc

    try:
        claims = jwt.decode(
            id_token,
            signing_key.key,
            algorithms=["RS256"],
            audience=client_id,
            issuer=_expected_issuer(tenant_id),
            options={"verify_aud": True, "verify_exp": True, "verify_iat": True},
        )
    except jwt.PyJWTError as exc:
        raise AzureADValidationError(f"ID token validation failed: {exc}") from exc

    return claims
