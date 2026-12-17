import { NextResponse } from "next/server";
import { apiHandler } from "@/lib/api/api-handler";
import { assertObjectId } from "@/lib/api/request";
import { requireAuthenticatedUser } from "@/lib/auth/authorization";
import { connectToDatabase } from "@/lib/db/mongodb";
import { PaymentModel } from "@/lib/db/models/payment.model";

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
    const payment = await PaymentModel.findOne({ _id: id, userId: user._id }).lean();
    if (!payment) {
      return NextResponse.json(
        { error: { code: "NOT_FOUND", message: "Payment not found." } },
        { status: 404 },
      );
    }

    return NextResponse.json({
      payment: {
        id: payment._id.toString(),
        receiver: payment.receiver,
        amount: payment.amount,
        tokenSymbol: payment.tokenSymbol,
        description: payment.description,
        status: payment.status,
        reference: payment.reference,
        createdAt: payment.createdAt.toISOString(),
      },
    });
  });
}
