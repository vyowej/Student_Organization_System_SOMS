-- Officer Hierarchy RBAC, Student Membership Application Types, and Organization Membership Types

-- 1. Organization membership & private access configuration columns
ALTER TABLE organizations
  ADD COLUMN IF NOT EXISTS membership_type VARCHAR(30) NOT NULL DEFAULT 'WIDE',
  ADD COLUMN IF NOT EXISTS private_access_mode VARCHAR(30) NOT NULL DEFAULT 'INVITE_ONLY',
  ADD COLUMN IF NOT EXISTS private_access_code VARCHAR(64),
  ADD COLUMN IF NOT EXISTS private_access_notes TEXT;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_org_membership_type') THEN
    ALTER TABLE organizations ADD CONSTRAINT chk_org_membership_type CHECK (
      membership_type IN ('WIDE', 'PRIVATE', 'OFFICER_ONLY')
    );
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_org_private_access_mode') THEN
    ALTER TABLE organizations ADD CONSTRAINT chk_org_private_access_mode CHECK (
      private_access_mode IN ('INVITE_ONLY', 'ACCESS_CODE', 'ELIGIBLE_ONLY')
    );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_orgs_membership_type
  ON organizations (membership_type);

-- 2. Application type (regular member vs officer position) on organization_applications
ALTER TABLE organization_applications
  ADD COLUMN IF NOT EXISTS application_type VARCHAR(20) NOT NULL DEFAULT 'MEMBER',
  ADD COLUMN IF NOT EXISTS desired_position member_position DEFAULT 'MEMBER',
  ADD COLUMN IF NOT EXISTS desired_committee VARCHAR(120);

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_org_app_type') THEN
    ALTER TABLE organization_applications ADD CONSTRAINT chk_org_app_type CHECK (
      application_type IN ('MEMBER', 'OFFICER')
    );
  END IF;
END $$;

-- 3. Per-organization Role-Based Access Control (RBAC) table
CREATE TABLE IF NOT EXISTS organization_role_permissions (
  id                 INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  organization_id    INTEGER     NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  role_code          VARCHAR(30) NOT NULL CHECK (
                         role_code IN (
                             'ADVISER', 'PRESIDENT', 'VICE_PRESIDENT', 'SECRETARY',
                             'TREASURER', 'AUDITOR', 'PRO', 'OTHER_OFFICER'
                         )
                     ),
  permissions        JSONB       NOT NULL DEFAULT '{}'::jsonb,
  presidential_grant BOOLEAN     NOT NULL DEFAULT false,
  updated_by         INTEGER     REFERENCES users(id) ON DELETE SET NULL,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (organization_id, role_code)
);

CREATE INDEX IF NOT EXISTS idx_org_role_permissions_org
  ON organization_role_permissions (organization_id);

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_org_role_permissions_updated_at') THEN
    CREATE TRIGGER trg_org_role_permissions_updated_at
      BEFORE UPDATE ON organization_role_permissions
      FOR EACH ROW EXECUTE FUNCTION set_updated_at();
  END IF;
END $$;
