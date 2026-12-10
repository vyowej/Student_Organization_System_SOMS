-- Event Banner Image Storage and QR-First Event Attendance Session Token

-- 1. Add validated event cover/banner image storage columns to events
ALTER TABLE events
  ADD COLUMN IF NOT EXISTS image_name VARCHAR(255),
  ADD COLUMN IF NOT EXISTS image_data TEXT;

-- 2. Ensure attendance_session_codes exists with a dedicated QR session token alongside the one-time fallback code
CREATE TABLE IF NOT EXISTS attendance_session_codes (
  event_id   INTEGER PRIMARY KEY REFERENCES events(id) ON DELETE CASCADE,
  code       VARCHAR(32) NOT NULL,
  qr_token   VARCHAR(64),
  active     BOOLEAN     NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE attendance_session_codes
  ADD COLUMN IF NOT EXISTS qr_token VARCHAR(64);

UPDATE attendance_session_codes
   SET qr_token = 'QR-' || UPPER(SUBSTRING(md5(event_id::text || code || clock_timestamp()::text) FROM 1 FOR 16))
 WHERE qr_token IS NULL OR qr_token = '';
