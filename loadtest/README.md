# Load Test Notes

The k6 scripts in this folder now treat expected business responses and system failures separately.

- `k6_adhesive.js` marks `400` as expected for withdraw/use/dispose flows, so `http_req_failed` is no longer inflated by "no stock" or invalid state transitions that the script already accepts.
- Random login traffic is disabled by default with `LOGIN_RATE=0.00`. This avoids tripping the backend login limiter during normal flow tests.
- Approval flows can use `ADMIN_TOKEN` to skip login entirely when you want to isolate business endpoints.

## Runtime Selection

If you do not set `BASE_URL`, the scripts use `RUNTIME` to pick a default target. The default runtime is `compose-host`.

- `RUNTIME=host`: backend running directly on your machine at `http://localhost:5000`
- `RUNTIME=compose-host`: backend published from compose/podman at `http://localhost:5001`
- `RUNTIME=gateway`: gateway published at `http://localhost:8080`
- `RUNTIME=podman-host`: k6 runs in a container and calls the host-published backend at `http://host.containers.internal:5001`
- `RUNTIME=podman-network`: k6 joins the same Podman network and calls `http://backend:5000`

You can always override all of the above with `-e BASE_URL=http://...`.

## Example Commands

Backend running directly on your machine:

```bash
k6 run -e RUNTIME=host loadtest/k6_adhesive.js
```

Backend from compose/podman on the same machine:

```bash
k6 run -e RUNTIME=compose-host loadtest/k6_adhesive.js
```

Run through the gateway:

```bash
k6 run -e RUNTIME=gateway loadtest/k6_cleanroom.js
```

Run k6 inside Podman against the host-published backend:

```bash
podman run --rm -v "$PWD/loadtest:/scripts" docker.io/grafana/k6:latest \
  run -e RUNTIME=podman-host /scripts/k6_adhesive.js
```

Run k6 inside the same Podman network as the app:

```bash
podman run --rm --network <compose_network> -v "$PWD/loadtest:/scripts" \
  docker.io/grafana/k6:latest run -e RUNTIME=podman-network \
  -e BACKEND_SERVICE=backend /scripts/k6_adhesive.js
```

## Useful Overrides

- `-e BASE_URL=http://localhost:5001`
- `-e LOGIN_RATE=0.01`
- `-e ADMIN_TOKEN=<jwt>`
- `-e VUS=30 -e DURATION=2m`
