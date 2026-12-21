import { NextResponse } from "next/server";
import { apiHandler } from "@/lib/api/api-handler";
import { requireOnboardedUser } from "@/lib/auth/authorization";
import { connectToDatabase } from "@/lib/db/mongodb";
import { PayrollModel } from "@/lib/db/models/payroll.model";
import { getPagination } from "@/lib/api/request";
import { enforceRateLimit } from "@/lib/security/rate-limit";

export const runtime = "nodejs";

export function GET(request: Request) {
  return apiHandler(async () => {
    const user = await requireOnboardedUser();
    await enforceRateLimit(
      request,
      "payroll-employee-list",
      30,
      60_000,
      user._id.toString(),
    );
    if (
      user.walletChainId !== 97 ||
      !user.walletAddress ||
      !/^0x[a-fA-F0-9]{40}$/.test(user.walletAddress)
    ) {
      return NextResponse.json({ items: [] });
    }

    await connectToDatabase();
    const { page, limit, skip } = getPagination(new URL(request.url));
    const filter = {
      companyId: { $ne: user._id },
      "items.walletAddress": {
        $regex: `^${user.walletAddress}$`,
        $options: "i",
      },
      "fhevmCommitments.0": { $exists: true },
    };
    const [records, total] = await Promise.all([
      PayrollModel.find(filter)
        .select(
          "_id status frequency periodStart periodEnd payDate fhevmCommitments.commitmentId fhevmCommitments.payrollVersion fhevmCommitments.confirmedAt",
        )
        .sort({ createdAt: -1, _id: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      PayrollModel.countDocuments(filter),
    ]);

    return NextResponse.json({
      items: records.flatMap((record) => {
        const commitment = record.fhevmCommitments?.at(-1);
        if (!commitment) return [];
        return [
          {
            id: record._id.toString(),
            status: record.status,
            frequency: record.frequency ?? "monthly",
            periodStart: record.periodStart ?? null,
            periodEnd: record.periodEnd ?? null,
            payDate: record.payDate ?? null,
            commitmentId: commitment.commitmentId,
            payrollVersion: commitment.payrollVersion,
            confirmedAt: commitment.confirmedAt.toISOString(),
          },
        ];
      }),
      pagination: { page, limit, total },
    });
  });
}
