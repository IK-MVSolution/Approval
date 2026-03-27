FROM ubuntu:24.04

# ติดตั้ง dependencies
RUN apt-get update && \
    apt-get install -y python3 python3-pip python3-dev \
    build-essential libpq-dev libffi-dev libssl-dev \
    libfreetype6-dev libjpeg-dev zlib1g-dev ghostscript && \
    apt-get clean

WORKDIR /app

# Copy requirements
COPY requirements.txt /tmp/requirements.txt
RUN pip3 install --no-cache-dir --break-system-packages -r /tmp/requirements.txt && \
    (pip3 uninstall -y jwt || true)

# Copy source code
COPY . /app

EXPOSE 5000

CMD ["gunicorn", "-c", "gunicorn.conf.py", "--bind", "0.0.0.0:5000", "app:app"]
