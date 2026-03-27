#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/../../.." && pwd)"
CA_DIR="${CA_DIR:-$SCRIPT_DIR/out}"
CERTS_DIR="${CERTS_DIR:-$PROJECT_ROOT/deploy/gateway/certs}"
DOMAIN_OR_IP="${1:-localhost}"
ROOT_CA_DAYS="${ROOT_CA_DAYS:-3650}"
SERVER_DAYS="${SERVER_DAYS:-825}"

mkdir -p "$CA_DIR" "$CERTS_DIR"

ROOT_KEY="$CA_DIR/rootCA.key"
ROOT_CRT="$CA_DIR/rootCA.crt"
SERVER_KEY="$CERTS_DIR/privkey.pem"
SERVER_CSR="$CA_DIR/server.csr"
SERVER_CRT="$CA_DIR/server.crt"
FULLCHAIN="$CERTS_DIR/fullchain.pem"
OPENSSL_CFG="$(mktemp)"

if [[ "${FORCE_RECREATE_CA:-0}" == "1" ]]; then
  rm -f "$ROOT_KEY" "$ROOT_CRT"
fi

if [[ ! -f "$ROOT_KEY" || ! -f "$ROOT_CRT" ]]; then
  openssl genrsa -out "$ROOT_KEY" 4096
  openssl req -x509 -new -nodes -key "$ROOT_KEY" -sha256 -days "$ROOT_CA_DAYS" \
    -out "$ROOT_CRT" -subj "/CN=NHK-Internal-Root-CA"
fi

if [[ "$DOMAIN_OR_IP" =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  SAN_MAIN="IP.2 = $DOMAIN_OR_IP"
  CN_VALUE="$DOMAIN_OR_IP"
else
  SAN_MAIN="DNS.3 = $DOMAIN_OR_IP"
  CN_VALUE="$DOMAIN_OR_IP"
fi

cat >"$OPENSSL_CFG" <<EOF
[req]
default_bits = 2048
prompt = no
default_md = sha256
distinguished_name = dn
req_extensions = v3_req

[dn]
CN = $CN_VALUE
O = NHK Approval
OU = Customer Deployment

[v3_req]
keyUsage = critical, digitalSignature, keyEncipherment
extendedKeyUsage = serverAuth
subjectAltName = @alt_names

[alt_names]
DNS.1 = localhost
DNS.2 = gateway.local
IP.1 = 127.0.0.1
$SAN_MAIN
EOF

openssl genrsa -out "$SERVER_KEY" 2048
openssl req -new -key "$SERVER_KEY" -out "$SERVER_CSR" -config "$OPENSSL_CFG"
openssl x509 -req -in "$SERVER_CSR" -CA "$ROOT_CRT" -CAkey "$ROOT_KEY" \
  -CAcreateserial -out "$SERVER_CRT" -days "$SERVER_DAYS" -sha256 \
  -extensions v3_req -extfile "$OPENSSL_CFG"

cat "$SERVER_CRT" "$ROOT_CRT" > "$FULLCHAIN"
chmod 600 "$SERVER_KEY"
rm -f "$SERVER_CSR" "$OPENSSL_CFG"

echo "Generated files:"
echo "  Root CA cert (import to AD Trusted Root): $ROOT_CRT"
echo "  Root CA key  (keep secret):              $ROOT_KEY"
echo "  Server cert chain for Traefik:           $FULLCHAIN"
echo "  Server key for Traefik:                  $SERVER_KEY"
echo
echo "Next:"
echo "  1) Import $ROOT_CRT into AD Trusted Root via GPO"
echo "  2) Run: podman compose -f docker-compose.vm.yml up -d --build"
