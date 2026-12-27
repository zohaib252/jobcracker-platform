"""SQLite persistence — Python port of server/db.ts.

Same schema, same tables, same database file (data/pathway.sqlite), so an
existing database created by the Express backend keeps working. Password
hashes are Node-scrypt compatible: Node's crypto.scryptSync(password, saltHex,
64) uses N=16384, r=8, p=1 with the hex salt string as UTF-8 salt bytes;
hashlib.scrypt with the same parameters verifies existing hashes, and new
hashes use the identical `scrypt:<saltHex>:<hashHex>` format.
"""
import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import sqlite3
import threading
import uuid
from datetime import datetime, timedelta, timezone

_lock = threading.Lock()
_conn = None


def db_path():
    return os.environ.get("DATABASE_PATH") or os.path.join(os.getcwd(), "data", "pathway.sqlite")


def get_db():
    global _conn
    if _conn is None:
        path = db_path()
        if path != ":memory:":
            os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
        _conn = sqlite3.connect(path, check_same_thread=False)
        _conn.row_factory = sqlite3.Row
        _conn.executescript(SCHEMA)
        _conn.commit()
    return _conn


def reset_db_for_tests():
    global _conn
    if _conn is not None:
        _conn.close()
    _conn = None


SCHEMA = """
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS profiles (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  payload_json TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS resumes (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  builder_json TEXT NOT NULL,
  enhanced_json TEXT NOT NULL,
  target_job_title TEXT NOT NULL DEFAULT '',
  cvs_created_count INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS job_preferences (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  payload_json TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS saved_jobs (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  job_id TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, job_id)
);
CREATE TABLE IF NOT EXISTS interview_reports (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  report_id TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, report_id)
);
CREATE TABLE IF NOT EXISTS activities (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  PRIMARY KEY (user_id, item_id)
);
CREATE TABLE IF NOT EXISTS notifications (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  PRIMARY KEY (user_id, item_id)
);
CREATE TABLE IF NOT EXISTS workflow_state (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  completed_steps_json TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS password_resets (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS profile_pictures (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  mime_type TEXT NOT NULL,
  data BLOB NOT NULL,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS app_state (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  payload_json TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
"""


def _scrypt(password, salt_hex):
    return hashlib.scrypt(
        password.encode("utf-8"), salt=salt_hex.encode("utf-8"),
        n=16384, r=8, p=1, dklen=64,
    )


def hash_password(password):
    salt = secrets.token_hex(16)
    return f"scrypt:{salt}:{_scrypt(password, salt).hex()}"


def verify_password(password, stored):
    parts = str(stored or "").split(":")
    if len(parts) != 3 or parts[0] != "scrypt" or not parts[1] or not parts[2]:
        return False
    try:
        expected = bytes.fromhex(parts[2])
        actual = _scrypt(password, parts[1])
    except (ValueError, MemoryError):
        return False
    return hmac.compare_digest(actual, expected)


def _row_to_user(row):
    if not row:
        return None
    return {
        "id": int(row["id"]), "name": row["name"], "email": row["email"],
        "passwordHash": row["password_hash"], "createdAt": row["created_at"],
    }


def create_user(name, email, password):
    with _lock:
        db = get_db()
        cur = db.execute(
            "INSERT INTO users (name,email,password_hash) VALUES (?,?,?)",
            (name, email.lower(), hash_password(password)),
        )
        db.commit()
        return get_user_by_id(cur.lastrowid)


def get_user_by_email(email):
    row = get_db().execute(
        "SELECT * FROM users WHERE email = ? COLLATE NOCASE", (email.strip(),)
    ).fetchone()
    return _row_to_user(row)


def get_user_by_id(user_id):
    row = get_db().execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    return _row_to_user(row)


def _token_hash(token):
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def create_session(user_id):
    token = base64.urlsafe_b64encode(secrets.token_bytes(32)).decode().rstrip("=")
    expires = (datetime.now(timezone.utc) + timedelta(days=14)).isoformat().replace("+00:00", "Z")
    with _lock:
        db = get_db()
        db.execute(
            "INSERT INTO sessions (token_hash,user_id,expires_at) VALUES (?,?,?)",
            (_token_hash(token), user_id, expires),
        )
        db.commit()
    return token


def _parse_iso(value):
    try:
        return datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None


def get_session_user(token):
    if not token:
        return None
    row = get_db().execute(
        "SELECT user_id, expires_at FROM sessions WHERE token_hash = ?", (_token_hash(token),)
    ).fetchone()
    if not row:
        return None
    expires = _parse_iso(row["expires_at"])
    if expires is None or expires < datetime.now(timezone.utc):
        return None
    return get_user_by_id(int(row["user_id"]))


def delete_session(token):
    if not token:
        return
    with _lock:
        db = get_db()
        db.execute("DELETE FROM sessions WHERE token_hash = ?", (_token_hash(token),))
        db.commit()


def delete_all_sessions(user_id):
    with _lock:
        db = get_db()
        db.execute("DELETE FROM sessions WHERE user_id = ?", (user_id,))
        db.commit()


def delete_user(user_id):
    with _lock:
        db = get_db()
        db.execute("PRAGMA foreign_keys = ON")
        db.execute("DELETE FROM users WHERE id = ?", (user_id,))
        db.commit()


def _parse(value, fallback):
    try:
        return json.loads(value) if value else fallback
    except (ValueError, TypeError):
        return fallback


KNOWN_STATE_KEYS = [
    "user", "targetJobTitle", "enhancedCV", "builderData", "cvsCreatedCount",
    "preferences", "savedJobs", "reports", "activities", "notifications",
    "completedSteps",
]


def extract_extra_state(state):
    if not isinstance(state, dict):
        return {}
    known = set(KNOWN_STATE_KEYS)
    return {k: v for k, v in state.items() if k not in known and v is not None}


def load_user_state(user_id):
    db = get_db()
    profile = db.execute("SELECT payload_json FROM profiles WHERE user_id=?", (user_id,)).fetchone()
    if not profile:
        return None
    resume = db.execute("SELECT * FROM resumes WHERE user_id=?", (user_id,)).fetchone()
    prefs = db.execute("SELECT payload_json FROM job_preferences WHERE user_id=?", (user_id,)).fetchone()
    workflow = db.execute("SELECT completed_steps_json FROM workflow_state WHERE user_id=?", (user_id,)).fetchone()
    app_state = db.execute("SELECT payload_json FROM app_state WHERE user_id=?", (user_id,)).fetchone()
    extra = _parse(app_state["payload_json"] if app_state else None, {})

    def listing(table):
        rows = db.execute(f"SELECT payload_json FROM {table} WHERE user_id=?", (user_id,)).fetchall()
        return [x for x in (_parse(r["payload_json"], None) for r in rows) if x]

    state = {}
    if isinstance(extra, dict):
        state.update(extra)
    state.update({
        "user": _parse(profile["payload_json"], None),
        "targetJobTitle": resume["target_job_title"] if resume else "",
        "enhancedCV": _parse(resume["enhanced_json"] if resume else None, None),
        "builderData": _parse(resume["builder_json"] if resume else None, None),
        "cvsCreatedCount": int(resume["cvs_created_count"]) if resume else 0,
        "preferences": _parse(prefs["payload_json"] if prefs else None, None),
        "savedJobs": listing("saved_jobs"),
        "reports": listing("interview_reports"),
        "activities": listing("activities"),
        "notifications": listing("notifications"),
        "completedSteps": _parse(workflow["completed_steps_json"] if workflow else None, {}),
    })
    return state


def save_user_state(user_id, state):
    with _lock:
        db = get_db()
        try:
            db.execute("BEGIN")
            db.execute(
                """INSERT INTO profiles(user_id,payload_json,updated_at) VALUES(?,?,CURRENT_TIMESTAMP)
                   ON CONFLICT(user_id) DO UPDATE SET payload_json=excluded.payload_json, updated_at=CURRENT_TIMESTAMP""",
                (user_id, json.dumps(state.get("user") or {})),
            )
            db.execute(
                """INSERT INTO resumes(user_id,builder_json,enhanced_json,target_job_title,cvs_created_count,updated_at)
                   VALUES(?,?,?,?,?,CURRENT_TIMESTAMP)
                   ON CONFLICT(user_id) DO UPDATE SET builder_json=excluded.builder_json,
                   enhanced_json=excluded.enhanced_json, target_job_title=excluded.target_job_title,
                   cvs_created_count=excluded.cvs_created_count, updated_at=CURRENT_TIMESTAMP""",
                (
                    user_id, json.dumps(state.get("builderData") or {}),
                    json.dumps(state.get("enhancedCV") or {}),
                    str(state.get("targetJobTitle") or ""),
                    int(state.get("cvsCreatedCount") or 0),
                ),
            )
            db.execute(
                """INSERT INTO job_preferences(user_id,payload_json,updated_at) VALUES(?,?,CURRENT_TIMESTAMP)
                   ON CONFLICT(user_id) DO UPDATE SET payload_json=excluded.payload_json, updated_at=CURRENT_TIMESTAMP""",
                (user_id, json.dumps(state.get("preferences") or {})),
            )
            db.execute(
                """INSERT INTO workflow_state(user_id,completed_steps_json,updated_at) VALUES(?,?,CURRENT_TIMESTAMP)
                   ON CONFLICT(user_id) DO UPDATE SET completed_steps_json=excluded.completed_steps_json, updated_at=CURRENT_TIMESTAMP""",
                (user_id, json.dumps(state.get("completedSteps") or {})),
            )
            db.execute(
                """INSERT INTO app_state(user_id,payload_json,updated_at) VALUES(?,?,CURRENT_TIMESTAMP)
                   ON CONFLICT(user_id) DO UPDATE SET payload_json=excluded.payload_json, updated_at=CURRENT_TIMESTAMP""",
                (user_id, json.dumps(extract_extra_state(state))),
            )
            for table, id_key, items in [
                ("saved_jobs", "job_id", state.get("savedJobs")),
                ("interview_reports", "report_id", state.get("reports")),
                ("activities", "item_id", state.get("activities")),
                ("notifications", "item_id", state.get("notifications")),
            ]:
                db.execute(f"DELETE FROM {table} WHERE user_id=?", (user_id,))
                for item in (items or [])[:500]:
                    if isinstance(item, dict):
                        db.execute(
                            f"INSERT INTO {table}(user_id,{id_key},payload_json) VALUES(?,?,?)",
                            (user_id, str(item.get("id") or uuid.uuid4()), json.dumps(item)),
                        )
            db.commit()
        except Exception:
            db.rollback()
            raise


def update_user_password(user_id, new_password, delete_sessions=True):
    with _lock:
        db = get_db()
        db.execute("UPDATE users SET password_hash = ? WHERE id = ?", (hash_password(new_password), user_id))
        if delete_sessions:
            db.execute("DELETE FROM sessions WHERE user_id = ?", (user_id,))
        db.commit()


PASSWORD_RESET_TTL = timedelta(minutes=30)


def create_password_reset(user_id, now=None):
    now = now or datetime.now(timezone.utc)
    token = base64.urlsafe_b64encode(secrets.token_bytes(32)).decode().rstrip("=")
    expires_at = (now + PASSWORD_RESET_TTL).isoformat().replace("+00:00", "Z")
    with _lock:
        db = get_db()
        db.execute("DELETE FROM password_resets WHERE user_id = ?", (user_id,))
        db.execute(
            "INSERT INTO password_resets (token_hash,user_id,expires_at) VALUES (?,?,?)",
            (_token_hash(token), user_id, expires_at),
        )
        db.commit()
    return {"token": token, "expiresAt": expires_at}


def consume_password_reset(token, new_password, now=None):
    if not token:
        return None
    now = now or datetime.now(timezone.utc)
    token_hash = _token_hash(token)
    row = get_db().execute(
        "SELECT user_id, expires_at FROM password_resets WHERE token_hash = ?", (token_hash,)
    ).fetchone()
    if not row:
        return None
    expires = _parse_iso(row["expires_at"])
    if expires is None or expires <= now:
        with _lock:
            db = get_db()
            db.execute("DELETE FROM password_resets WHERE token_hash = ?", (token_hash,))
            db.commit()
        return None
    user_id = int(row["user_id"])
    with _lock:
        db = get_db()
        db.execute("DELETE FROM password_resets WHERE user_id = ?", (user_id,))
        db.commit()
    update_user_password(user_id, new_password, delete_sessions=True)
    return get_user_by_id(user_id)


MAX_PROFILE_PICTURE_BYTES = int(1.5 * 1024 * 1024)


def _sniff_image_mime(data):
    if len(data) >= 8 and data[:8] == b"\x89PNG\r\n\x1a\n":
        return "image/png"
    if len(data) >= 3 and data[:3] == b"\xff\xd8\xff":
        return "image/jpeg"
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return None


def parse_profile_picture_data_url(data_url):
    match = re.fullmatch(r"data:(image/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=\s]+)", str(data_url or ""))
    if not match:
        return {"ok": False, "error": "Please upload a PNG, JPEG or WebP image."}
    declared = match.group(1)
    try:
        data = base64.b64decode(re.sub(r"\s", "", match.group(2)), validate=False)
    except Exception:
        return {"ok": False, "error": "That image could not be read. Please try another file."}
    if not data:
        return {"ok": False, "error": "That image file is empty."}
    if len(data) > MAX_PROFILE_PICTURE_BYTES:
        return {"ok": False, "error": "Profile picture must be 1.5 MB or smaller."}
    if _sniff_image_mime(data) != declared:
        return {"ok": False, "error": "That file does not look like a valid PNG, JPEG or WebP image."}
    return {"ok": True, "mimeType": declared, "data": data}


def save_profile_picture(user_id, mime_type, data):
    with _lock:
        db = get_db()
        db.execute(
            """INSERT INTO profile_pictures(user_id,mime_type,data,updated_at) VALUES(?,?,?,CURRENT_TIMESTAMP)
               ON CONFLICT(user_id) DO UPDATE SET mime_type=excluded.mime_type,
               data=excluded.data, updated_at=CURRENT_TIMESTAMP""",
            (user_id, mime_type, data),
        )
        db.commit()


def get_profile_picture(user_id):
    row = get_db().execute(
        "SELECT mime_type, data, updated_at FROM profile_pictures WHERE user_id=?", (user_id,)
    ).fetchone()
    if not row:
        return None
    return {"mimeType": row["mime_type"], "data": bytes(row["data"]), "updatedAt": row["updated_at"]}


def delete_profile_picture(user_id):
    with _lock:
        db = get_db()
        db.execute("DELETE FROM profile_pictures WHERE user_id = ?", (user_id,))
        db.commit()
