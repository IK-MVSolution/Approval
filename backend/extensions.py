from flask_sqlalchemy import SQLAlchemy
from flask_mail import Mail
from flask_caching import Cache
from flask_limiter import Limiter
from flask_limiter.util import get_remote_address

db = SQLAlchemy()
mail = Mail()
cache = Cache()
limiter = Limiter(key_func=get_remote_address, default_limits=["600/minute"], storage_uri="memory://")
