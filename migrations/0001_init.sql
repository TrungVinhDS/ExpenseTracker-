CREATE TABLE users (
  id           INTEGER PRIMARY KEY,
  telegram_id  INTEGER NOT NULL UNIQUE,
  currency     TEXT NOT NULL DEFAULT 'VND',
  timezone     TEXT NOT NULL DEFAULT 'Asia/Ho_Chi_Minh',
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE transactions (
  id           INTEGER PRIMARY KEY,
  user_id      INTEGER NOT NULL REFERENCES users(id),
  type         TEXT NOT NULL CHECK (type IN ('expense','income')),
  amount       INTEGER NOT NULL CHECK (amount > 0),
  currency     TEXT NOT NULL DEFAULT 'VND',
  description  TEXT NOT NULL,
  category     TEXT,
  occurred_on  TEXT NOT NULL,
  status       TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('pending','confirmed')),
  source_msg   INTEGER,
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_tx_user_date ON transactions(user_id, occurred_on);
CREATE INDEX idx_tx_user_cat  ON transactions(user_id, category);

CREATE TABLE ai_classifications (
  id              INTEGER PRIMARY KEY,
  transaction_id  INTEGER NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
  model           TEXT NOT NULL,
  predicted       TEXT NOT NULL,
  confidence      REAL NOT NULL,
  probabilities   TEXT NOT NULL,
  final_category  TEXT,
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE bot_updates (
  update_id     INTEGER PRIMARY KEY,
  processed_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
