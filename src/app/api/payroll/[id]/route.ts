import { NextResponse } from "next/server";
import { apiHandler } from "@/lib/api/api-handler";
import { assertObjectId } from "@/lib/api/request";
import { requireAuthenticatedUser } from "@/lib/auth/authorization";
import { connectToDatabase } from "@/lib/db/mongodb";
import { PayrollModel } from "@/lib/db/models/payroll.model";

export const runtime = "nodejs";

export function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return apiHandler(async () => {
    const user = await requireAuthenticatedUser();
    const { id } = await context.params;
    assertObjectId(id);
    await connectToDatabase();
    const payroll = await PayrollModel.findOne({
      _id: id,
      companyId: user._id,
    }).lean();
    if (!payroll) {
      return NextResponse.json(
        { error: { code: "NOT_FOUND", message: "Payroll record not found." } },
        { status: 404 },
      );
    }

    return NextResponse.json({
      payroll: {
        id: payroll._id.toString(),
        employeeIds: payroll.employeeIds.map((employeeId) => employeeId.toString()),
        totalAmount: payroll.totalAmount,
        status: payroll.status,
        reference: payroll.reference,
        createdAt: payroll.createdAt.toISOString(),
      },
    });
  });
}
