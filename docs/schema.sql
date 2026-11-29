CREATE TABLE audit (id INTEGER PRIMARY KEY, created_at TEXT NOT NULL, username TEXT NOT NULL, action TEXT NOT NULL, target TEXT NOT NULL);

CREATE TABLE notifications (id INTEGER PRIMARY KEY, dedupe TEXT UNIQUE, kind TEXT NOT NULL, visit_id TEXT, message TEXT NOT NULL, created_at TEXT NOT NULL, resolved_at TEXT, delivery TEXT DEFAULT 'in_app', attempts INTEGER DEFAULT 0, next_attempt INTEGER DEFAULT 0);

CREATE TABLE portal (id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL, document TEXT NOT NULL);

CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, username TEXT REFERENCES users(username), csrf TEXT NOT NULL, expires INTEGER NOT NULL);

CREATE TABLE uploads (id TEXT PRIMARY KEY, filename TEXT UNIQUE NOT NULL, original_name TEXT NOT NULL, kind TEXT NOT NULL, category TEXT NOT NULL, visit_id TEXT, username TEXT NOT NULL REFERENCES users(username));

CREATE TABLE users (username TEXT PRIMARY KEY, role TEXT CHECK(role IN ('owner','sitter')) NOT NULL, salt TEXT NOT NULL, password_hash TEXT NOT NULL, active INTEGER DEFAULT 1);
