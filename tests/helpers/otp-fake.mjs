function cloneDate(value) {
  return value instanceof Date ? new Date(value) : value;
}

function cloneDoc(doc) {
  if (!doc) return null;
  return {
    ...doc,
    expiresAt: new Date(doc.expiresAt),
    createdAt: new Date(doc.createdAt),
    consumedAt: doc.consumedAt ? new Date(doc.consumedAt) : null,
  };
}

function matchesFilter(doc, filter) {
  for (const [key, condition] of Object.entries(filter)) {
    const value = doc[key];
    if (condition === null) {
      if (value !== null && value !== undefined) return false;
      continue;
    }
    if (condition instanceof Date) {
      if (!(value instanceof Date) || value.getTime() !== condition.getTime()) return false;
      continue;
    }
    if (condition && typeof condition === "object") {
      if ("$gt" in condition) {
        const target = condition.$gt;
        const current = value instanceof Date ? value.getTime() : value;
        const bound = target instanceof Date ? target.getTime() : target;
        if (current == null || !(current > bound)) return false;
      }
      if ("$lt" in condition) {
        const target = condition.$lt;
        const current = value instanceof Date ? value.getTime() : value;
        const bound = target instanceof Date ? target.getTime() : target;
        if (current == null || !(current < bound)) return false;
      }
      continue;
    }
    if (value !== condition) return false;
  }
  return true;
}

function compareNewestFirst(left, right) {
  const timeDiff = right.createdAt.getTime() - left.createdAt.getTime();
  if (timeDiff !== 0) return timeDiff;
  return right._id.localeCompare(left._id);
}

function makeQuery(executor) {
  const query = {
    sort() {
      return query;
    },
    select() {
      return query;
    },
    then(resolve, reject) {
      return Promise.resolve().then(executor).then(resolve, reject);
    },
    catch(reject) {
      return query.then(undefined, reject);
    },
  };
  return query;
}

// In-memory stand-in for the OtpModel operations used by the OTP routes.
// Each operation completes its read/modify/write synchronously before yielding, matching MongoDB
// single-document atomicity closely enough to exercise concurrent route handlers.
export function installOtpModelFake(OtpModel) {
  let docs = [];
  let sequence = 0;

  function nextId() {
    sequence += 1;
    return `otp_${String(sequence).padStart(6, "0")}`;
  }

  function sortedMatches(filter) {
    return docs.filter((doc) => matchesFilter(doc, filter)).sort(compareNewestFirst);
  }

  OtpModel.findOne = (filter) =>
    makeQuery(() => cloneDoc(sortedMatches(filter)[0] ?? null));

  OtpModel.findOneAndUpdate = async (filter, update) => {
    const doc = sortedMatches(filter)[0];
    if (!doc) return null;
    if (update.$inc) {
      for (const [key, amount] of Object.entries(update.$inc)) {
        doc[key] = (doc[key] ?? 0) + amount;
      }
    }
    if (update.$set) {
      for (const [key, value] of Object.entries(update.$set)) {
        doc[key] = cloneDate(value);
      }
    }
    return cloneDoc(doc);
  };

  OtpModel.create = async (input) => {
    const email = String(input.email).toLowerCase();
    if (docs.some((doc) => doc.email === email && doc.consumedAt === null)) {
      const error = new Error("E11000 duplicate key error");
      error.code = 11000;
      throw error;
    }
    const now = new Date();
    const doc = {
      _id: nextId(),
      email,
      codeHash: input.codeHash,
      attempts: input.attempts ?? 0,
      expiresAt: new Date(input.expiresAt),
      consumedAt: input.consumedAt ? new Date(input.consumedAt) : null,
      createdAt: input.createdAt ? new Date(input.createdAt) : now,
      updatedAt: now,
    };
    docs.push(doc);
    return cloneDoc(doc);
  };

  OtpModel.updateMany = async (filter, update) => {
    let modifiedCount = 0;
    for (const doc of docs) {
      if (!matchesFilter(doc, filter)) continue;
      if (update.$set) {
        for (const [key, value] of Object.entries(update.$set)) {
          doc[key] = cloneDate(value);
          modifiedCount += 1;
        }
      }
    }
    return { modifiedCount };
  };

  OtpModel.deleteOne = async (filter) => {
    const index = docs.findIndex((doc) => matchesFilter(doc, filter));
    if (index === -1) return { deletedCount: 0 };
    docs.splice(index, 1);
    return { deletedCount: 1 };
  };

  return {
    reset() {
      docs = [];
      sequence = 0;
    },
    insert(input) {
      const now = new Date();
      const doc = {
        _id: nextId(),
        email: String(input.email).toLowerCase(),
        codeHash: input.codeHash,
        attempts: input.attempts ?? 0,
        expiresAt: new Date(input.expiresAt),
        consumedAt: input.consumedAt ? new Date(input.consumedAt) : null,
        createdAt: input.createdAt ? new Date(input.createdAt) : now,
        updatedAt: now,
      };
      docs.push(doc);
      return cloneDoc(doc);
    },
    all() {
      return docs.map(cloneDoc);
    },
    backdateLatest(email, milliseconds) {
      const target = String(email).toLowerCase();
      const latest = docs
        .filter((doc) => doc.email === target)
        .sort(compareNewestFirst)[0];
      if (latest) latest.createdAt = new Date(Date.now() - milliseconds);
    },
  };
}
