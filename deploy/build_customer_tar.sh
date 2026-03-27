#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
DIST_DIR="${DIST_DIR:-$PROJECT_ROOT/dist}"
RELEASE_NAME="${1:-nhk-approval-customer-$(date +%Y%m%d-%H%M)}"
RELEASE_DIR="$DIST_DIR/$RELEASE_NAME"

mkdir -p "$RELEASE_DIR/deploy/gateway" "$RELEASE_DIR/backend" "$RELEASE_DIR/docs"

copy_if_exists() {
  local src="$1"
  local dst="$2"
  if [[ -e "$src" ]]; then
    cp -R "$src" "$dst"
  fi
}

# Core runtime files
copy_if_exists "$PROJECT_ROOT/docker-compose.prod.yml" "$RELEASE_DIR/docker-compose.yml"
copy_if_exists "$PROJECT_ROOT/deploy/gateway/traefik.monolith.tls.yml" "$RELEASE_DIR/deploy/gateway/traefik.monolith.tls.yml"
copy_if_exists "$PROJECT_ROOT/deploy/gateway/certs" "$RELEASE_DIR/deploy/gateway/certs"
copy_if_exists "$PROJECT_ROOT/backend/doc_counter.json" "$RELEASE_DIR/backend/doc_counter.json"

# Documentation for customer handoff
copy_if_exists "$PROJECT_ROOT/DEPLOYMENT_GUIDE_CUSTOMER.md" "$RELEASE_DIR/DEPLOYMENT_GUIDE_CUSTOMER.md"
copy_if_exists "$PROJECT_ROOT/DEPLOYMENT_CHECKLIST_CUSTOMER.md" "$RELEASE_DIR/DEPLOYMENT_CHECKLIST_CUSTOMER.md"
copy_if_exists "$PROJECT_ROOT/docs/AD_VM_TEST_SETUP.md" "$RELEASE_DIR/docs/AD_VM_TEST_SETUP.md"

# Optional: include image archive for offline environments
if command -v podman >/dev/null 2>&1; then
  BACKEND_IMAGE="${BACKEND_IMAGE:-nhk-backend:customer-v1}"
  FRONTEND_IMAGE="${FRONTEND_IMAGE:-nhk-frontend:customer-v1}"
  if podman image exists "$BACKEND_IMAGE" && podman image exists "$FRONTEND_IMAGE"; then
    mkdir -p "$RELEASE_DIR/images"
    podman save -o "$RELEASE_DIR/images/nhk-images.tar" "$BACKEND_IMAGE" "$FRONTEND_IMAGE"
  fi
fi

tar -C "$DIST_DIR" -czf "$DIST_DIR/$RELEASE_NAME.tar.gz" "$RELEASE_NAME"

echo "Created package:"
echo "  $DIST_DIR/$RELEASE_NAME.tar.gz"
echo
echo "Unpack command (customer side):"
echo "  tar -xzf $RELEASE_NAME.tar.gz"
