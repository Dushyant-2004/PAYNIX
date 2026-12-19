import { test } from "node:test";
import assert from "node:assert/strict";
import { ensureOriginalBackup } from "../scripts/migrate-payroll-statuses.mjs";

const PAYROLL_ID = "payroll-1";

function payrollDoc(status = "pending") {
  return {
    _id: PAYROLL_ID,
    status,
    createdAt: new Date("2024-01-01T00:00:00.000Z"),
  };
}

function validBackup(overrides = {}) {
  const doc = payrollDoc();
  return {
    _id: "old-backup-id",
    payrollId: PAYROLL_ID,
    originalStatus: doc.status,
    document: doc,
    backedUpAt: new Date("2024-01-02T00:00:00.000Z"),
    migrationId: "old-migration",
    ...overrides,
  };
}

test("migration preserves existing duplicate backups and counts them as reused", async () => {
  let insertCalls = 0;
  const backups = {
    async findOne() {
      return validBackup();
    },
    async insertOne() {
      insertCalls += 1;
    },
  };

  const result = await ensureOriginalBackup(backups, payrollDoc(), "new-migration");
  assert.equal(result, "existing");
  assert.equal(insertCalls, 0);
});

test("migration creates one insert-only backup with a deterministic _id", async () => {
  let stored = null;
  let insertCalls = 0;
  const backups = {
    async findOne() {
      return stored;
    },
    async insertOne(doc) {
      insertCalls += 1;
      stored = doc;
    },
  };

  const first = await ensureOriginalBackup(backups, payrollDoc(), "migration-1");
  assert.equal(first, "created");
  assert.equal(insertCalls, 1);
  assert.equal(stored._id, PAYROLL_ID);
  assert.equal(stored.payrollId, PAYROLL_ID);
  assert.equal(stored.originalStatus, "pending");
  assert.equal(stored.document.status, "pending");
  const originalBackup = stored;

  const second = await ensureOriginalBackup(backups, payrollDoc("completed"), "migration-2");
  assert.equal(second, "existing");
  assert.equal(insertCalls, 1);
  assert.deepEqual(stored, originalBackup);
});

test("migration handles a concurrent insert race without overwriting the winner", async () => {
  let lookup = 0;
  const winner = validBackup();
  const backups = {
    async findOne() {
      lookup += 1;
      return lookup === 1 ? null : winner;
    },
    async insertOne() {
      throw Object.assign(new Error("duplicate key"), { code: 11000 });
    },
  };

  const result = await ensureOriginalBackup(backups, payrollDoc(), "migration-race");
  assert.equal(result, "existing");
  assert.equal(lookup, 2);
});

test("migration refuses an incomplete existing backup and a conflicting insert", async () => {
  const incomplete = {
    async findOne() {
      return { _id: "old-backup-id", payrollId: PAYROLL_ID };
    },
    async insertOne() {
      throw new Error("must not insert");
    },
  };
  await assert.rejects(
    ensureOriginalBackup(incomplete, payrollDoc(), "migration-corrupt"),
    /incomplete/,
  );

  const conflicting = {
    async findOne() {
      return null;
    },
    async insertOne() {
      throw Object.assign(new Error("duplicate key"), { code: 11000 });
    },
  };
  await assert.rejects(
    ensureOriginalBackup(conflicting, payrollDoc(), "migration-conflict"),
    /without a verifiable backup/,
  );
});
