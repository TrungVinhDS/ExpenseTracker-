-- Money the owner already had before using the bot. Balance = opening + all income - all expense.
ALTER TABLE users ADD COLUMN opening_balance INTEGER NOT NULL DEFAULT 0;
