import { NextResponse } from "next/server";
import { apiHandler } from "@/lib/api/api-handler";
import { assertObjectId } from "@/lib/api/request";
import { requireOnboardedUser } from "@/lib/auth/authorization";
import { connectToDatabase } from "@/lib/db/mongodb";
import { PayrollModel } from "@/lib/db/models/payroll.model";
import { serializePayrollDetail } from "@/lib/payroll/presentation";

export const runtime = "nodejs";

export function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return apiHandler(async () => {
    const user = await requireOnboardedUser();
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
      payroll: serializePayrollDetail(payroll),
    });
  });
}
