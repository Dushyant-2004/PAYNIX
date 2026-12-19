import { NextResponse } from "next/server";
import { ApiError } from "@/lib/api/api-error";
import { apiHandler } from "@/lib/api/api-handler";
import { assertObjectId, isDuplicateKeyError, readJsonBody } from "@/lib/api/request";
import { requireOnboardedUser } from "@/lib/auth/authorization";
import { connectToDatabase } from "@/lib/db/mongodb";
import { EmployeeModel } from "@/lib/db/models/employee.model";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { requireSameOrigin } from "@/lib/security/request";
import { employeePatchSchema } from "@/lib/validation/schemas";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

export function PATCH(request: Request, context: RouteContext) {
  return apiHandler(async () => {
    requireSameOrigin(request);
    await enforceRateLimit(request, "employee-update", 30);
    const user = await requireOnboardedUser();
    const { id } = await context.params;
    assertObjectId(id);
    const parsed = employeePatchSchema.safeParse(await readJsonBody(request));
    if (!parsed.success || Object.keys(parsed.data ?? {}).length === 0) {
      throw new ApiError(400, "Provide valid employee fields to update.", "VALIDATION_ERROR");
    }

    await connectToDatabase();
    try {
      const employee = await EmployeeModel.findOneAndUpdate(
        { _id: id, companyId: user._id },
        { $set: parsed.data },
        { new: true, runValidators: true },
      ).select("_id name email walletAddress salaryAmount salaryFrequency currency role");

      if (!employee) {
        return NextResponse.json(
          { error: { code: "NOT_FOUND", message: "Employee not found." } },
          { status: 404 },
        );
      }

      return NextResponse.json({
        employee: {
          id: employee._id.toString(),
          name: employee.name,
          email: employee.email,
          walletAddress: employee.walletAddress,
          salaryAmount: employee.salaryAmount,
          salaryFrequency: employee.salaryFrequency ?? "monthly",
          currency: employee.currency ?? "USD",
          role: employee.role,
        },
      });
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        throw new ApiError(409, "An employee with this email already exists.", "EMAIL_IN_USE");
      }
      throw error;
    }
  });
}

export function DELETE(request: Request, context: RouteContext) {
  return apiHandler(async () => {
    requireSameOrigin(request);
    await enforceRateLimit(request, "employee-delete", 30);
    const user = await requireOnboardedUser();
    const { id } = await context.params;
    assertObjectId(id);
    await connectToDatabase();
    const result = await EmployeeModel.deleteOne({ _id: id, companyId: user._id });
    if (result.deletedCount === 0) {
      return NextResponse.json(
        { error: { code: "NOT_FOUND", message: "Employee not found." } },
        { status: 404 },
      );
    }
    return NextResponse.json({ success: true });
  });
}
