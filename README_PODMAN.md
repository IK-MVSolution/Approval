# NHK Approve System - Podman Deployment Guide

This guide explains how to build and run the NHK Approve System using Podman.

## Prerequisites

1.  **Podman**: Ensure Podman is installed and running.
    *   **Windows**: Install Podman Desktop or Podman CLI. Initialize the machine with `podman machine init` and start it with `podman machine start`.
    *   **Linux**: Install `podman`.
2.  **Podman Compose**: A tool for defining and running multi-container applications with Podman.
    *   Install via pip: `pip install podman-compose`
    *   Or use `docker-compose` if you have it, pointing to the Podman socket.

## Deployment Steps

1.  **Open Terminal**: Navigate to the project root directory.

2.  **Build and Start**:
    Run the following command to build the images and start the containers:
    ```bash
    podman-compose up --build -d
    ```
    *   `--build`: Rebuilds images if Dockerfiles have changed.
    *   `-d`: Detached mode (runs in background).

3.  **Verify Status**:
    Check if containers are running:
    ```bash
    podman-compose ps
    ```

## Accessing the Application

The application is exposed via a Gateway (Traefik) on port **8582**.

*   **URL**: `http://mvsolotion-nhkworkflow.local:8582/`
    *   Ensure this name resolves to the server IP (hosts file or DNS).
    *   If testing locally, use `http://localhost:8582/`.
*   **IP fallback**: `http://<SERVER_IP>:8582/`
    *   Replace `<SERVER_IP>` with the IP address of the server PC (e.g., `192.168.1.x`).

The Gateway handles routing for:
*   Frontend: `http://<SERVER_IP>:8582/`
*   Backend API: `http://<SERVER_IP>:8582/api/`

**Note**: You can also access the frontend directly on port `4475` and backend on `5000`, but using port `8582` is recommended as it handles API routing automatically, avoiding issues with IP addresses changing.

## Stopping the Application

To stop the containers:
```bash
podman-compose down
```

## Troubleshooting

*   **Frontend API Errors**: If the frontend cannot connect to the backend, ensure you are accessing the site via the Gateway (`http://mvsolotion-nhkworkflow.local:8582/` or `http://<SERVER_IP>:8582/`). If you access via port 4475, the frontend might try to connect to `localhost:5000` which won't work from other devices.
*   **Permission Issues**: On Linux, you might need `sudo` if not running in rootless mode (though Podman is typically rootless).
*   **Firewall**: Ensure port **8582** is allowed through the firewall on the Server PC.
