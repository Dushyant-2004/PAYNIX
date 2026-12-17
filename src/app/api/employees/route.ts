import { NextResponse } from "next/server";
import { ApiError } from "@/lib/api/api-error";
import { apiHandler } from "@/lib/api/api-handler";
import { getPagination, isDuplicateKeyError, readJsonBody } from "@/lib/api/request";
import { requireAuthenticatedUser } from "@/lib/auth/authorization";
import { connectToDatabase } from "@/lib/db/mongodb";
import { EmployeeModel } from "@/lib/db/models/employee.model";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { requireSameOrigin } from "@/lib/security/request";
import { employeeCreateSchema } from "@/lib/validation/schemas";

export const runtime = "nodejs";

export function GET(request: Request) {
  return apiHandler(async () => {
    const user = await requireAuthenticatedUser();
    await connectToDatabase();
    const url = new URL(request.url);
    const { page, limit, skip } = getPagination(url);
    const query = url.searchParams.get("q")?.trim().slice(0, 80);
    const filter = {
      companyId: user._id,
      ...(query
        ? {
            $or: [
              { name: { $regex: escapeRegExp(query), $options: "i" } },
              { email: { $regex: escapeRegExp(query), $options: "i" } },
            ],
          }
        : {}),
    };
    const [items, total] = await Promise.all([
      EmployeeModel.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      EmployeeModel.countDocuments(filter),
    ]);

    return NextResponse.json({
      items: items.map((item) => ({
        id: item._id.toString(),
        name: item.name,
        email: item.email,
        walletAddress: item.walletAddress,
        salaryAmount: item.salaryAmount,
        role: item.role,
        createdAt: item.createdAt.toISOString(),
      })),
      pagination: { page, limit, total },
    });
  });
}

export function POST(request: Request) {
  return apiHandler(async () => {
    requireSameOrigin(request);
    enforceRateLimit(request, "employee-create", 20);
    const user = await requireAuthenticatedUser();
    const parsed = employeeCreateSchema.safeParse(await readJsonBody(request));
    if (!parsed.success) {
      throw new ApiError(400, "Check the employee details and try again.", "VALIDATION_ERROR");
    }

    await connectToDatabase();
    try {
      const employee = await EmployeeModel.create({
        ...parsed.data,
        companyId: user._id,
      });
      return NextResponse.json(
        {
          employee: {
            id: employee._id.toString(),
            name: employee.name,
            email: employee.email,
            role: employee.role,
            salaryAmount: employee.salaryAmount,
          },
        },
        { status: 201 },
      );
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        throw new ApiError(409, "An employee with this email already exists.", "EMAIL_IN_USE");
      }
      throw error;
    }
  });
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
