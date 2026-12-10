-- Add REJECTED user_status value and student COR verification columns
ALTER TYPE user_status ADD VALUE IF NOT EXISTS 'REJECTED';

ALTER TABLE students
  ADD COLUMN IF NOT EXISTS cor_rejection_reason TEXT,
  ADD COLUMN IF NOT EXISTS cor_reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS cor_reviewed_at TIMESTAMPTZ;
