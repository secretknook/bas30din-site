-- 1 Dec 2026: owner "deletes" a chat → hidden for the whole clinic from that moment back (messages stay on the server for the monthly count and for support).
CREATE TABLE IF NOT EXISTS chat_hidden (
  clinic_id  text NOT NULL REFERENCES clinics(id),
  phone      text NOT NULL,          -- full number, or '*' = every chat
  before     timestamptz NOT NULL DEFAULT now(),
  by_user    text NOT NULL DEFAULT '',
  PRIMARY KEY (clinic_id, phone)
);
