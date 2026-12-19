#!/usr/bin/env node
import { randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";
import mongoose from "mongoose";

const LEGACY_STATUSES = ["pending", "completed"];
const TARGET_STATUS = "needs-review";
const PAYROLL_COLLECTION = "payrolls";
const BACKUP_COLLECTION = "payroll_legacy_backups";

export function parseArgs(argv) {
  const args = { apply: false, uri: "", help: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--apply") args.apply = true;
    else if (arg === "--help" || arg === "-h") args.help = true;
    else if (arg === "--uri") args.uri = argv[index + 1] ?? "";
    else if (arg.startsWith("--uri=")) args.uri = arg.slice("--uri=".length);
  }
  return args;
}

function isDuplicateKeyError(error) {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === 11000
  );
}

function errorMessage(error) {
  return error instanceof Error ? error.message : String(error);
}

function assertValidBackup(backup) {
  if (
    !backup ||
    typeof backup.originalStatus !== "string" ||
    !backup.document ||
    typeof backup.document !== "object"
  ) {
    throw new Error(
      "Existing backup document is incomplete; refusing to overwrite or migrate.",
    );
  }
}

export async function ensureOriginalBackup(backups, payrollDoc, migrationId) {
  const existing = await backups.findOne({ payrollId: payrollDoc._id });
  if (existing) {
    assertValidBackup(existing);
    return "existing";
  }

  const backupDoc = {
    // Deterministic _id provides uniqueness without requiring a unique secondary index
    // that could fail because older duplicate backups already exist.
    _id: payrollDoc._id,
    payrollId: payrollDoc._id,
    originalStatus: payrollDoc.status,
    document: payrollDoc,
    backedUpAt: new Date(),
    migrationId,
  };

  try {
    await backups.insertOne(backupDoc);
  } catch (error) {
    if (!isDuplicateKeyError(error)) throw error;
    const raced = await backups.findOne({ payrollId: payrollDoc._id });
    if (!raced) {
      throw new Error("Backup insert conflicted without a verifiable backup.");
    }
    assertValidBackup(raced);
    return "existing";
  }

  const verified = await backups.findOne({ payrollId: payrollDoc._id });
  if (!verified) {
    throw new Error("Backup document could not be verified.");
  }
  assertValidBackup(verified);
  return "created";
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  if (args.help) {
    console.log(`Usage:
  node scripts/migrate-payroll-statuses.mjs            # dry run, no writes
  node scripts/migrate-payroll-statuses.mjs --apply    # back up and migrate

Environment:
  MONGODB_URI (required) or pass --uri=<connection string>

This migration only moves legacy payroll statuses "pending" and "completed"
to "needs-review" and preserves the original value in legacyStatus.
It never sets approvedAt, paidAt, execution, or any settlement field.
Backups use the payroll _id as their _id and are insert-only, so reruns and
existing duplicate backups never overwrite an original backup. Existing
duplicate backup records are preserved and do not block migration. A payroll
record is only updated after a valid backup exists.`);
    return;
  }

  const uri = args.uri || process.env.MONGODB_URI;
  if (!uri) {
    console.error("MONGODB_URI is required. Set it in the environment or pass --uri=...");
    process.exitCode = 1;
    return;
  }

  const migrationId = `payroll-legacy-${new Date().toISOString()}-${randomUUID()}`;

  await mongoose.connect(uri, { serverSelectionTimeoutMS: 8000 });
  try {
    const db = mongoose.connection.db;
    if (!db) throw new Error("MongoDB connection did not expose a database.");

    const payrolls = db.collection(PAYROLL_COLLECTION);
    const backups = db.collection(BACKUP_COLLECTION);

    const counts = await payrolls
      .aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }, { $sort: { _id: 1 } }])
      .toArray();

    console.log("Payroll status counts:");
    if (counts.length === 0) {
      console.log("  (no payroll records)");
    } else {
      for (const row of counts) {
        console.log(`  ${row._id ?? "(missing)"}: ${row.count}`);
      }
    }

    const legacy = await payrolls
      .find({ status: { $in: LEGACY_STATUSES }, legacyStatus: { $exists: false } })
      .sort({ _id: 1 })
      .toArray();

    console.log(`\nLegacy records needing review: ${legacy.length}`);

    if (legacy.length === 0) {
      console.log("Nothing to migrate. The migration is already applied or no legacy rows exist.");
      return;
    }

    for (const doc of legacy.slice(0, 20)) {
      console.log(`  ${doc._id.toString()}  status=${doc.status}`);
    }
    if (legacy.length > 20) {
      console.log(`  ...and ${legacy.length - 20} more`);
    }

    if (!args.apply) {
      console.log("\nDry run only. Re-run with --apply to back up and migrate.");
      return;
    }

    let migrated = 0;
    let skipped = 0;
    let backupsCreated = 0;
    let backupsReused = 0;
    let backupFailures = 0;
    let updateFailures = 0;

    for (const doc of legacy) {
      try {
        const backupResult = await ensureOriginalBackup(backups, doc, migrationId);
        if (backupResult === "created") backupsCreated += 1;
        else backupsReused += 1;
      } catch (error) {
        backupFailures += 1;
        console.error(
          `  ${doc._id.toString()}: backup failed; record was NOT migrated (${errorMessage(error)})`,
        );
        continue;
      }

      try {
        const result = await payrolls.updateOne(
          {
            _id: doc._id,
            status: doc.status,
            legacyStatus: { $exists: false },
          },
          {
            $set: {
              status: TARGET_STATUS,
              legacyStatus: doc.status,
              legacyMigratedAt: new Date(),
            },
          },
        );
        if (result.modifiedCount === 1) migrated += 1;
        else skipped += 1;
      } catch (error) {
        updateFailures += 1;
        console.error(
          `  ${doc._id.toString()}: update failed after backup (${errorMessage(error)})`,
        );
      }
    }

    console.log(
      `\nMigration summary: migrated=${migrated}, skipped=${skipped}, backupsCreated=${backupsCreated}, backupsReused=${backupsReused}, backupFailures=${backupFailures}, updateFailures=${updateFailures}.`,
    );
    if (backupFailures > 0 || updateFailures > 0) {
      console.error(
        "Migration incomplete. Re-run --apply after resolving the failures; existing backups will not be overwritten and already migrated records are skipped.",
      );
      process.exitCode = 1;
    } else {
      console.log("No record was marked approved or paid.");
    }
  } finally {
    await mongoose.disconnect();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await main();
  } catch (error) {
    console.error(`Migration failed: ${errorMessage(error)}`);
    process.exitCode = 1;
  }
}
