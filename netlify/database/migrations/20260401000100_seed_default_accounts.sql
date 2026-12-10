-- Seed default administrator, coordinator flag, real adviser password hashes,
-- and prepared faculty adviser accounts for any seeded organizations without one.
-- Matches backend/init-db.js exactly and is idempotent on initial Netlify Database provisioning.

INSERT INTO users (email, password_hash, first_name, last_name, role, status)
SELECT
  'admin@wmsu.edu.ph',
  '$2b$10$/uNiVsaxG3wVo82Ptzqq3udQCqz8tdElQQFFdTEfOUOjBjQZGWek.',
  'System',
  'Administrator',
  'ADMIN',
  'ACTIVE'
WHERE NOT EXISTS (
  SELECT 1 FROM users WHERE role = 'ADMIN'
);

UPDATE advisers a
   SET is_coordinator = true
  FROM users u
 WHERE u.id = a.user_id
   AND lower(u.email) = 'marjorie.rojas@wmsu.edu.ph';

UPDATE users
   SET password_hash = '$2b$10$/OAhzchfNYy01I37kJR6aeb3Xq3G5WtSNuP4NxRPb8Nf4jpQiXX3S',
       status = 'ACTIVE'
 WHERE role = 'ADVISER'
   AND password_hash = '$2b$10$YtC9QkW56A0.gsroDeUstueoAUsaEz/VqiXMMt3Zbg/J1BMEIp1ZO';

DO $$
DECLARE
  org RECORD;
  raw_slug TEXT;
  adv_email TEXT;
  adv_label TEXT;
  emp_num TEXT;
  new_user_id INT;
  new_adviser_id INT;
BEGIN
  FOR org IN
    SELECT o.id, o.name, o.acronym, o.college_id
      FROM organizations o
     WHERE NOT EXISTS (
       SELECT 1 FROM organization_advisers oa
        WHERE oa.organization_id = o.id AND oa.ended_at IS NULL
     )
     ORDER BY o.id ASC
  LOOP
    raw_slug := regexp_replace(lower(COALESCE(NULLIF(org.acronym, ''), org.name, 'org')), '[^a-z0-9]+', '', 'g');
    raw_slug := left(COALESCE(NULLIF(raw_slug, ''), 'org'), 22);
    adv_email := 'adviser.' || raw_slug || '.' || org.id || '@wmsu.edu.ph';
    adv_label := COALESCE(NULLIF(org.acronym, ''), left(org.name, 24));
    emp_num := 'EMP-PREP-' || lpad(org.id::text, 3, '0');

    INSERT INTO users (email, password_hash, first_name, last_name, role, status)
    VALUES (
      adv_email,
      '$2b$10$/OAhzchfNYy01I37kJR6aeb3Xq3G5WtSNuP4NxRPb8Nf4jpQiXX3S',
      adv_label || ' Adviser',
      '(Prepared)',
      'ADVISER',
      'ACTIVE'
    )
    ON CONFLICT (lower(email)) DO UPDATE SET status = 'ACTIVE'
    RETURNING id INTO new_user_id;

    INSERT INTO advisers (user_id, employee_number, title, college_id)
    VALUES (new_user_id, emp_num, 'Prof.', org.college_id)
    ON CONFLICT (user_id) DO UPDATE
      SET employee_number = COALESCE(advisers.employee_number, EXCLUDED.employee_number),
          college_id = COALESCE(advisers.college_id, EXCLUDED.college_id)
    RETURNING id INTO new_adviser_id;

    INSERT INTO organization_advisers (organization_id, adviser_id, assigned_at)
    VALUES (org.id, new_adviser_id, now())
    ON CONFLICT (organization_id) WHERE ended_at IS NULL DO NOTHING;
  END LOOP;
END $$;
