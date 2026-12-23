"""MySQL database connection pool helper and schema initialization."""
import ssl
from contextlib import contextmanager
from urllib.parse import parse_qs, unquote, urlparse

import pymysql
from pymysql.cursors import DictCursor

import config

_schema_ready = False

SCHEMA_STATEMENTS = (
    """
    CREATE TABLE IF NOT EXISTS users (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(32) NOT NULL,
        email VARCHAR(120) NOT NULL UNIQUE,
        pw_salt CHAR(32) NOT NULL,
        pw_hash CHAR(128) NOT NULL,
        created_at BIGINT UNSIGNED NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    """,
    """
    CREATE TABLE IF NOT EXISTS sessions (
        token_hash CHAR(64) NOT NULL PRIMARY KEY,
        user_id BIGINT UNSIGNED NOT NULL,
        created_at BIGINT UNSIGNED NOT NULL,
        INDEX idx_sessions_user_id (user_id),
        CONSTRAINT fk_sessions_user
            FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    """,
    """
    CREATE TABLE IF NOT EXISTS contact_messages (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(80) NOT NULL,
        email VARCHAR(120) NOT NULL,
        topic VARCHAR(32) NOT NULL,
        message TEXT NOT NULL,
        created_at BIGINT UNSIGNED NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    """,
)


def _truthy_ssl(value: str) -> bool:
    return value.strip().lower() in ("1", "true", "yes", "require", "required", "verify_ca", "verify_identity")


def get_mysql_config() -> dict:
    """Build PyMySQL connect() keyword arguments from MYSQL_URL or MYSQL_* env vars."""
    if config.MYSQL_URL:
        parsed = urlparse(config.MYSQL_URL)
        if parsed.scheme not in ("mysql", "mysql+pymysql"):
            raise ValueError(f"Unsupported database URL scheme: {parsed.scheme!r} (expected mysql://)")
        query = parse_qs(parsed.query)
        ssl_mode = (
            query.get("ssl-mode", [""])[0]
            or query.get("ssl_mode", [""])[0]
            or query.get("ssl", [""])[0]
        )
        use_ssl = config.MYSQL_SSL or _truthy_ssl(ssl_mode)
        params = {
            "host": parsed.hostname or "localhost",
            "port": parsed.port or 3306,
            "user": unquote(parsed.username or "root"),
            "password": unquote(parsed.password or ""),
            "database": parsed.path.lstrip("/") or "wpm_lab",
        }
    else:
        use_ssl = config.MYSQL_SSL
        params = {
            "host": config.MYSQL_HOST,
            "port": config.MYSQL_PORT,
            "user": config.MYSQL_USER,
            "password": config.MYSQL_PASSWORD,
            "database": config.MYSQL_DATABASE,
        }

    params.update(
        {
            "charset": "utf8mb4",
            "cursorclass": DictCursor,
            "autocommit": False,
            "connect_timeout": 5,
            "read_timeout": 10,
            "write_timeout": 10,
        }
    )

    if use_ssl:
        params["ssl"] = ssl.create_default_context()

    return params


def get_conn() -> pymysql.connections.Connection:
    """Open a new MySQL connection using the configured settings."""
    return pymysql.connect(**get_mysql_config())


@contextmanager
def db_cursor():
    """Yield a DictCursor inside a transaction, committing on success and rolling back on error."""
    conn = get_conn()
    try:
        with conn.cursor() as cur:
            yield cur
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db(force: bool = False) -> None:
    """Create the MySQL tables if they do not already exist."""
    global _schema_ready
    if _schema_ready and not force:
        return
    with db_cursor() as cur:
        for stmt in SCHEMA_STATEMENTS:
            cur.execute(stmt)
    _schema_ready = True


def reset_schema_cache() -> None:
    """Reset the cached schema-initialized flag (useful in tests)."""
    global _schema_ready
    _schema_ready = False
