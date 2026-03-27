import os

from celery import Celery

BROKER_URL = os.getenv("CELERY_BROKER_URL", "redis://localhost:6379/0")
RESULT_BACKEND = os.getenv("CELERY_RESULT_BACKEND", BROKER_URL)

celery_app = Celery(
  "nhk_tasks",
  broker=BROKER_URL,
  backend=RESULT_BACKEND,
  include=[
    "tasks.email_tasks",
  ],
)

celery_app.conf.update(
  task_serializer="json",
  result_serializer="json",
  accept_content=["json"],
  task_acks_late=True,
  worker_prefetch_multiplier=1,
)
