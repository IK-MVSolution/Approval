#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
OUT_DIR="${2:-$SCRIPT_DIR/certs}"
DOMAIN_OR_IP="${1:-localhost}"
DAYS="${3:-825}"

mkdir -p "$OUT_DIR"
OPENSSL_CFG="$(mktemp)"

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
x509_extensions = v3_req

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

openssl req -x509 -nodes -newkey rsa:2048 \
  -keyout "$OUT_DIR/privkey.pem" \
  -out "$OUT_DIR/fullchain.pem" \
  -days "$DAYS" \
  -config "$OPENSSL_CFG"

rm -f "$OPENSSL_CFG"

echo "Generated:"
echo "  $OUT_DIR/fullchain.pem"
echo "  $OUT_DIR/privkey.pem"
echo
echo "Start stack:"
echo "  docker compose -f docker-compose.prod.yml up -d"
