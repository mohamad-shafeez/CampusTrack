-- CampusTrack database invariants that Prisma cannot express directly.
-- Run after `prisma migrate dev` / `prisma db push`, before seeding.

CREATE EXTENSION IF NOT EXISTS btree_gist;

-- One active assignment per asset.
CREATE UNIQUE INDEX IF NOT EXISTS one_active_assignment_per_asset
  ON asset_assignments ("assetId")
  WHERE "endedAt" IS NULL;

-- Only one open transfer request per asset.
CREATE UNIQUE INDEX IF NOT EXISTS one_pending_transfer_per_asset
  ON asset_transfer_requests ("assetId")
  WHERE status = 'REQUESTED';

-- Only one open registration request per contact/employee identity.
CREATE UNIQUE INDEX IF NOT EXISTS one_open_registration_email
  ON registration_requests (lower(email))
  WHERE status IN ('PENDING', 'APPROVED', 'INVITATION_SENT');
CREATE UNIQUE INDEX IF NOT EXISTS one_open_registration_employee
  ON registration_requests ("employeeId")
  WHERE status IN ('PENDING', 'APPROVED', 'INVITATION_SENT');
CREATE UNIQUE INDEX IF NOT EXISTS one_open_registration_phone
  ON registration_requests (phone)
  WHERE status IN ('PENDING', 'APPROVED', 'INVITATION_SENT');

-- Reserved time ranges cannot overlap for the same asset.
DO $$
BEGIN
  ALTER TABLE asset_reservations
    ADD CONSTRAINT no_overlapping_reservations
    EXCLUDE USING gist (
      "assetId" WITH =,
      tstzrange("startAt", "endAt", '[)') WITH &&
    )
    WHERE (status IN ('APPROVED', 'CHECKED_OUT', 'OVERDUE'));
EXCEPTION
  -- The exclusion constraint is backed by an index with the same name.
  -- Re-running the constraint on an existing database reports duplicate_table.
  WHEN duplicate_object OR duplicate_table THEN NULL;
END $$;

-- Basic data checks.
DO $$
BEGIN
  ALTER TABLE assets ADD CONSTRAINT assets_purchase_cost_nonnegative CHECK ("purchaseCost" >= 0);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE asset_assignments ADD CONSTRAINT assignments_end_after_start CHECK ("endedAt" IS NULL OR "endedAt" > "assignedAt");
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE asset_transfer_requests ADD CONSTRAINT transfer_has_target CHECK ("targetUserId" IS NOT NULL OR "targetDepartmentId" IS NOT NULL);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE asset_reservations ADD CONSTRAINT reservation_end_after_start CHECK ("endAt" > "startAt");
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE procurement_requests ADD CONSTRAINT procurement_quantity_positive CHECK (quantity > 0);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE verification_sessions ADD CONSTRAINT verification_scope_department_check CHECK (
    (scope = 'COLLEGE' AND "departmentId" IS NULL) OR
    (scope = 'DEPARTMENT' AND "departmentId" IS NOT NULL)
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE users ADD CONSTRAINT admin_department_scope_check CHECK (
    role = 'ADMIN' OR "departmentId" IS NOT NULL
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Helpful query indexes.
CREATE INDEX IF NOT EXISTS assets_name_lower_idx ON assets (lower(name));
CREATE INDEX IF NOT EXISTS assets_search_code_idx ON assets (lower("assetCode"));
CREATE INDEX IF NOT EXISTS users_name_lower_idx ON users (lower("fullName"));

-- Foreign keys for scalar references that Prisma intentionally leaves as IDs.
DO $$
BEGIN
  ALTER TABLE asset_assignments ADD CONSTRAINT assignments_department_fk FOREIGN KEY ("departmentId") REFERENCES departments(id);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE asset_assignments ADD CONSTRAINT assignments_assignee_fk FOREIGN KEY ("assignedToUserId") REFERENCES users(id);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE asset_assignments ADD CONSTRAINT assignments_assigner_fk FOREIGN KEY ("assignedByUserId") REFERENCES users(id);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE asset_transfer_requests ADD CONSTRAINT transfers_requester_fk FOREIGN KEY ("requestedByUserId") REFERENCES users(id);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE asset_transfer_requests ADD CONSTRAINT transfers_target_user_fk FOREIGN KEY ("targetUserId") REFERENCES users(id);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE asset_transfer_requests ADD CONSTRAINT transfers_target_department_fk FOREIGN KEY ("targetDepartmentId") REFERENCES departments(id);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE asset_history ADD CONSTRAINT history_actor_fk FOREIGN KEY ("actorUserId") REFERENCES users(id);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE asset_history ADD CONSTRAINT history_department_fk FOREIGN KEY ("departmentId") REFERENCES departments(id);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE verification_expected_assets ADD CONSTRAINT verification_expected_asset_fk FOREIGN KEY ("assetId") REFERENCES assets(id);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE verification_scans ADD CONSTRAINT verification_scan_asset_fk FOREIGN KEY ("assetId") REFERENCES assets(id);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE verification_scans ADD CONSTRAINT verification_scan_user_fk FOREIGN KEY ("scannedByUserId") REFERENCES users(id);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE asset_reservations ADD CONSTRAINT reservations_requester_fk FOREIGN KEY ("requestedByUserId") REFERENCES users(id);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE asset_reservations ADD CONSTRAINT reservations_department_fk FOREIGN KEY ("departmentId") REFERENCES departments(id);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE procurement_requests ADD CONSTRAINT procurement_department_fk FOREIGN KEY ("departmentId") REFERENCES departments(id);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE procurement_requests ADD CONSTRAINT procurement_requester_fk FOREIGN KEY ("requestedByUserId") REFERENCES users(id);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE procurement_requests ADD CONSTRAINT procurement_category_fk FOREIGN KEY ("categoryId") REFERENCES asset_categories(id);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Append-only asset history and audit log.
CREATE OR REPLACE FUNCTION campustrack_reject_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'CampusTrack append-only table: % rows cannot be updated or deleted', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS asset_history_append_only ON asset_history;
CREATE TRIGGER asset_history_append_only
  BEFORE UPDATE OR DELETE ON asset_history
  FOR EACH ROW EXECUTE FUNCTION campustrack_reject_mutation();

DROP TRIGGER IF EXISTS audit_logs_append_only ON audit_logs;
CREATE TRIGGER audit_logs_append_only
  BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION campustrack_reject_mutation();
