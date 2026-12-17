import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { ApiError } from "@/lib/api/api-error";
import { apiHandler } from "@/lib/api/api-handler";
import { getPagination, readJsonBody } from "@/lib/api/request";
import { requireAuthenticatedUser } from "@/lib/auth/authorization";
import { connectToDatabase } from "@/lib/db/mongodb";
import { PaymentModel, type PaymentRecord } from "@/lib/db/models/payment.model";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { requireSameOrigin } from "@/lib/security/request";
import { paymentCreateSchema } from "@/lib/validation/schemas";

export const runtime = "nodejs";

export function GET(request: Request) {
  return apiHandler(async () => {
    const user = await requireAuthenticatedUser();
    await connectToDatabase();
    const { page, limit, skip } = getPagination(new URL(request.url));
    const candidateStatus = new URL(request.url).searchParams.get("status");
    let status: PaymentRecord["status"] | undefined;
    if (candidateStatus) {
      if (!isPaymentStatus(candidateStatus)) {
        throw new ApiError(400, "Invalid payment status.", "INVALID_FILTER");
      }
      status = candidateStatus;
    }

    const filter = {
      userId: user._id,
      ...(status ? { status } : {}),
    };
    const [items, total] = await Promise.all([
      PaymentModel.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit).lean(),
      PaymentModel.countDocuments(filter),
    ]);

    return NextResponse.json({
      items: items.map((item) => ({
        id: item._id.toString(),
        receiver: item.receiver,
        amount: item.amount,
        tokenSymbol: item.tokenSymbol,
        description: item.description,
        status: item.status,
        reference: item.reference,
        createdAt: item.createdAt.toISOString(),
      })),
      pagination: { page, limit, total },
    });
  });
}

function isPaymentStatus(value: string): value is PaymentRecord["status"] {
  return value === "pending" || value === "completed" || value === "failed";
}

export function POST(request: Request) {
  return apiHandler(async () => {
    requireSameOrigin(request);
    enforceRateLimit(request, "payment-create", 10);
    const user = await requireAuthenticatedUser();
    const parsed = paymentCreateSchema.safeParse(await readJsonBody(request));
    if (!parsed.success) {
      throw new ApiError(400, "Check the payment details and try again.", "VALIDATION_ERROR");
    }

    await connectToDatabase();
    const payment = await PaymentModel.create({
      userId: user._id,
      sender: user.name,
      ...parsed.data,
      reference: randomUUID(),
      status: "pending",
    });

    return NextResponse.json(
      {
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
        notice: "This creates an application record only; no blockchain transfer was made.",
      },
      { status: 201 },
    );
  });
}
