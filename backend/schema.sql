CREATE TABLE IF NOT EXISTS attempts (
  id uuid PRIMARY KEY,
  lesson text NOT NULL,
  answer smallint NOT NULL CHECK (answer BETWEEN 0 AND 2),
  move text NOT NULL,
  note text NOT NULL,
  hinted boolean NOT NULL,
  seconds integer NOT NULL CHECK (seconds BETWEEN 0 AND 86400),
  idea_ok boolean NOT NULL,
  move_ok boolean NOT NULL,
  played_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE attempts ADD COLUMN IF NOT EXISTS prediction text NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS attempts_recent ON attempts (played_at DESC, id);
CREATE TABLE IF NOT EXISTS games (
  id uuid PRIMARY KEY,
  title text NOT NULL,
  moves text[] NOT NULL,
  side text NOT NULL CHECK (side IN ('w', 'b')),
  added_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
