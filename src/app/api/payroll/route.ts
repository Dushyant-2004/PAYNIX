import { createHash, randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { ApiError } from "@/lib/api/api-error";
import { apiHandler } from "@/lib/api/api-handler";
import {
  getPagination,
  isDuplicateKeyError,
  readJsonBody,
} from "@/lib/api/request";
import { requireOnboardedUser } from "@/lib/auth/authorization";
import { connectToDatabase } from "@/lib/db/mongodb";
import { EmployeeModel } from "@/lib/db/models/employee.model";
import { PayrollModel } from "@/lib/db/models/payroll.model";
import type { PayrollFrequency, PayrollRunType } from "@/lib/payroll/constants";
import {
  serializePayrollDetail,
  serializePayrollSummary,
  type PayrollSource,
} from "@/lib/payroll/presentation";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { requireSameOrigin } from "@/lib/security/request";
import {
  fromScaledAmount,
  isPayrollTotalInRange,
  sumScaledAmounts,
} from "@/lib/utils/money";
import { payrollCreateV2Schema } from "@/lib/validation/schemas";

export const runtime = "nodejs";

function hashValue(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

function buildPayrollIdentity(input: {
  runType: PayrollRunType;
  frequency: PayrollFrequency;
  periodStart: string;
  periodEnd: string;
  payDate: string;
  employeeIds: string[];
  reason?: string;
  correctsPayrollId?: string;
}) {
  const runIdentity = JSON.stringify({
    runType: input.runType,
    frequency: input.frequency,
    periodStart: input.periodStart,
    periodEnd: input.periodEnd,
    currency: "USD",
    employeeIds: [...input.employeeIds].sort(),
    reason: input.reason ?? "",
    correctsPayrollId: input.correctsPayrollId ?? "",
  });

  return {
    runKey: hashValue(`run:${runIdentity}`),
    requestHash: hashValue(`request:${runIdentity}:${input.payDate}`),
    periodKey: `${input.frequency}:${input.periodStart}:${input.periodEnd}`,
  };
}

export function GET(request: Request) {
  return apiHandler(async () => {
    const user = await requireOnboardedUser();
    await connectToDatabase();
    const { page, limit, skip } = getPagination(new URL(request.url));
    const filter = { companyId: user._id };
    const [items, total] = await Promise.all([
      PayrollModel.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      PayrollModel.countDocuments(filter),
    ]);

    return NextResponse.json({
      items: items.map(serializePayrollSummary),
      pagination: { page, limit, total },
    });
  });
}

export function POST(request: Request) {
  return apiHandler(async () => {
    requireSameOrigin(request);
    await enforceRateLimit(request, "payroll-create", 10);
    const user = await requireOnboardedUser();
    const parsed = payrollCreateV2Schema.safeParse(await readJsonBody(request));
    if (!parsed.success) {
      const duplicateEmployees = parsed.error.issues.some(
        (issue) =>
          issue.path[0] === "employeeIds" &&
          issue.message === "Duplicate employees are not allowed.",
      );
      if (duplicateEmployees) {
        throw new ApiError(
          400,
          "Duplicate employees are not allowed.",
          "DUPLICATE_EMPLOYEE",
        );
      }
      throw new ApiError(
        400,
        "Check the payroll details and try again.",
        "VALIDATION_ERROR",
      );
    }

    const input = parsed.data;
    const idempotencyKey = input.idempotencyKey;
    const identity = buildPayrollIdentity(input);

    await connectToDatabase();

    const replayExisting = (existing: PayrollSource) => {
      if (existing.requestHash !== identity.requestHash) {
        throw new ApiError(
          409,
          "This idempotency key was already used with a different payroll request.",
          "IDEMPOTENCY_CONFLICT",
        );
      }
      return NextResponse.json(
        {
          payroll: serializePayrollDetail(existing),
          replayed: true,
          notice: "This payroll draft already exists; no new payroll was created.",
        },
        { status: 200 },
      );
    };

    if (idempotencyKey) {
      const existing = await PayrollModel.findOne({
        companyId: user._id,
        idempotencyKey,
      }).lean();
      if (existing) return replayExisting(existing);
    }

    const duplicateRun = await PayrollModel.findOne({
      companyId: user._id,
      runKey: identity.runKey,
    }).lean();
    if (duplicateRun) {
      throw new ApiError(
        409,
        "A matching payroll run already exists for this company.",
        "DUPLICATE_PAYROLL",
      );
    }

    if (input.correctsPayrollId) {
      const original = await PayrollModel.findOne({
        _id: input.correctsPayrollId,
        companyId: user._id,
      })
        .select("_id")
        .lean();
      if (!original) {
        throw new ApiError(
          400,
          "The referenced payroll was not found for this company.",
          "INVALID_CORRECTION_PAYROLL",
        );
      }
    }

    const employees = await EmployeeModel.find({
      companyId: user._id,
      _id: { $in: input.employeeIds },
    }).select(
      "_id name email walletAddress salaryAmount salaryFrequency currency role",
    );
    if (employees.length !== input.employeeIds.length) {
      throw new ApiError(
        400,
        "One or more employees could not be found.",
        "INVALID_EMPLOYEES",
      );
    }

    const employeesById = new Map(
      employees.map((employee) => [employee._id.toString(), employee]),
    );
    const orderedEmployees = input.employeeIds.flatMap((employeeId) => {
      const employee = employeesById.get(employeeId);
      return employee ? [employee] : [];
    });
    if (orderedEmployees.length !== input.employeeIds.length) {
      throw new ApiError(
        400,
        "One or more employees could not be found.",
        "INVALID_EMPLOYEES",
      );
    }

    const salaryAmounts: string[] = [];
    const items = orderedEmployees.map((employee) => {
      const salaryFrequency = employee.salaryFrequency ?? "monthly";
      const currency = employee.currency ?? "USD";
      if (salaryFrequency !== input.frequency) {
        throw new ApiError(
          400,
          "All selected employees must have the same salary frequency as the payroll.",
          "SALARY_FREQUENCY_MISMATCH",
        );
      }
      if (currency !== "USD") {
        throw new ApiError(
          400,
          "Only USD payrolls are supported.",
          "UNSUPPORTED_CURRENCY",
        );
      }

      salaryAmounts.push(employee.salaryAmount);
      return {
        employeeId: employee._id,
        name: employee.name,
        email: employee.email,
        walletAddress: employee.walletAddress ?? "",
        role: employee.role,
        salaryFrequency,
        amount: employee.salaryAmount,
        currency,
      };
    });

    let totalScaled: bigint;
    try {
      totalScaled = sumScaledAmounts(salaryAmounts);
    } catch {
      throw new ApiError(
        400,
        "One or more employees has an invalid salary amount.",
        "INVALID_SALARY_AMOUNT",
      );
    }
    if (!isPayrollTotalInRange(totalScaled)) {
      throw new ApiError(
        400,
        "Payroll total is outside the supported range.",
        "PAYROLL_TOTAL_OUT_OF_RANGE",
      );
    }

    const now = new Date();
    let payroll;
    try {
      payroll = await PayrollModel.create({
        companyId: user._id,
        employeeIds: orderedEmployees.map((employee) => employee._id),
        totalAmount: fromScaledAmount(totalScaled),
        status: "draft",
        reference: randomUUID(),
        ...(idempotencyKey ? { idempotencyKey } : {}),
        requestHash: identity.requestHash,
        runType: input.runType,
        runKey: identity.runKey,
        periodKey: identity.periodKey,
        frequency: input.frequency,
        periodStart: input.periodStart,
        periodEnd: input.periodEnd,
        payDate: input.payDate,
        currency: "USD",
        items,
        statusHistory: [
          {
            status: "draft",
            action: "created",
            at: now,
            by: user._id,
          },
        ],
        ...(input.reason ? { reason: input.reason } : {}),
        ...(input.correctsPayrollId
          ? { correctsPayrollId: input.correctsPayrollId }
          : {}),
      });
    } catch (error) {
      if (!isDuplicateKeyError(error)) throw error;
      if (idempotencyKey) {
        const existing = await PayrollModel.findOne({
          companyId: user._id,
          idempotencyKey,
        }).lean();
        if (existing) return replayExisting(existing);
      }
      const existingRun = await PayrollModel.findOne({
        companyId: user._id,
        runKey: identity.runKey,
      }).lean();
      if (existingRun) {
        throw new ApiError(
          409,
          "A matching payroll run already exists for this company.",
          "DUPLICATE_PAYROLL",
        );
      }
      throw new ApiError(
        409,
        "Unable to create a unique payroll record. Please retry.",
        "DUPLICATE_PAYROLL",
      );
    }

    return NextResponse.json(
      {
        payroll: serializePayrollDetail(payroll),
        notice: "This creates a payroll draft only; no payment was executed.",
      },
      { status: 201 },
    );
  });
}
