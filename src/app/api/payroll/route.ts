import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { ApiError } from "@/lib/api/api-error";
import { apiHandler } from "@/lib/api/api-handler";
import { getPagination, readJsonBody } from "@/lib/api/request";
import { requireOnboardedUser } from "@/lib/auth/authorization";
import { connectToDatabase } from "@/lib/db/mongodb";
import { EmployeeModel } from "@/lib/db/models/employee.model";
import { PayrollModel } from "@/lib/db/models/payroll.model";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { requireSameOrigin } from "@/lib/security/request";
import { payrollCreateSchema } from "@/lib/validation/schemas";
import { fromScaledAmount, isPayrollTotalInRange, sumScaledAmounts } from "@/lib/utils/money";

export const runtime = "nodejs";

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
      items: items.map((item) => ({
        id: item._id.toString(),
        employeeCount: item.employeeIds.length,
        totalAmount: item.totalAmount,
        status: item.status,
        reference: item.reference,
        createdAt: item.createdAt.toISOString(),
      })),
      pagination: { page, limit, total },
    });
  });
}

export function POST(request: Request) {
  return apiHandler(async () => {
    requireSameOrigin(request);
    await enforceRateLimit(request, "payroll-create", 10);
    const user = await requireOnboardedUser();
    const parsed = payrollCreateSchema.safeParse(await readJsonBody(request));
    if (!parsed.success) {
      throw new ApiError(400, "Select one or more valid employees.", "VALIDATION_ERROR");
    }

    const employeeIds = [...new Set(parsed.data.employeeIds)];
    if (employeeIds.length !== parsed.data.employeeIds.length) {
      throw new ApiError(400, "Duplicate employees are not allowed.", "DUPLICATE_EMPLOYEE");
    }

    await connectToDatabase();
    const employees = await EmployeeModel.find({
      companyId: user._id,
      _id: { $in: employeeIds },
    }).select("_id salaryAmount");
    if (employees.length !== employeeIds.length) {
      throw new ApiError(400, "One or more employees could not be found.", "INVALID_EMPLOYEES");
    }

    let totalAmount: bigint;
    try {
      totalAmount = sumScaledAmounts(
        employees.map((employee) => employee.salaryAmount),
      );
    } catch {
      throw new ApiError(
        400,
        "One or more employees has an invalid salary amount.",
        "INVALID_SALARY_AMOUNT",
      );
    }
    if (!isPayrollTotalInRange(totalAmount)) {
      throw new ApiError(
        400,
        "Payroll total is outside the supported range.",
        "PAYROLL_TOTAL_OUT_OF_RANGE",
      );
    }
    const payroll = await PayrollModel.create({
      companyId: user._id,
      employeeIds: employees.map((employee) => employee._id),
      totalAmount: fromScaledAmount(totalAmount),
      status: "draft",
      reference: randomUUID(),
    });

    return NextResponse.json(
      {
        payroll: {
          id: payroll._id.toString(),
          employeeCount: payroll.employeeIds.length,
          totalAmount: payroll.totalAmount,
          status: payroll.status,
          reference: payroll.reference,
        },
        notice: "This creates a payroll record only; no payment was executed.",
      },
      { status: 201 },
    );
  });
}
