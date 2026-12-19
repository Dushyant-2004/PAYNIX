import { NextResponse } from "next/server";
import { ApiError } from "@/lib/api/api-error";
import { apiHandler } from "@/lib/api/api-handler";
import { assertObjectId, readJsonBody } from "@/lib/api/request";
import { requireOnboardedUser } from "@/lib/auth/authorization";
import { connectToDatabase } from "@/lib/db/mongodb";
import { PayrollModel } from "@/lib/db/models/payroll.model";
import { serializePayrollDetail } from "@/lib/payroll/presentation";
import {
  PAYROLL_ACTION_LABELS,
  PAYROLL_TRANSITIONS,
  getPayrollApprovalIssue,
} from "@/lib/payroll/workflow";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { requireSameOrigin } from "@/lib/security/request";
import { payrollActionSchema } from "@/lib/validation/schemas";

export const runtime = "nodejs";

const ACTION_NOTICES: Record<string, string> = {
  approve: "Payroll approved. No payment was executed.",
  process: "Payroll moved to processing. No funds were moved.",
  fail: "Payroll marked as failed.",
  retry: "Payroll returned to approved for a safe retry.",
  reopen: "Payroll reopened as a draft.",
};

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

export function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return apiHandler(async () => {
    requireSameOrigin(request);
    await enforceRateLimit(request, "payroll-transition", 30);
    const user = await requireOnboardedUser();
    const { id } = await context.params;
    assertObjectId(id);
    const parsed = payrollActionSchema.safeParse(await readJsonBody(request));
    if (!parsed.success) {
      throw new ApiError(
        400,
        "Check the payroll action and try again.",
        "VALIDATION_ERROR",
      );
    }

    const input = parsed.data;
    const transition = PAYROLL_TRANSITIONS[input.action];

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

    if (payroll.status !== transition.from) {
      throw new ApiError(
        409,
        `This payroll cannot ${PAYROLL_ACTION_LABELS[input.action].toLowerCase()} from its current status.`,
        "INVALID_TRANSITION",
      );
    }

    if (
      input.action === "approve" ||
      input.action === "process" ||
      input.action === "retry"
    ) {
      const issue = getPayrollApprovalIssue(payroll);
      if (issue) throw new ApiError(400, issue, "INVALID_PAYROLL");
    }

    const now = new Date();
    const set: Record<string, unknown> = { status: transition.to };
    const unset: Record<string, ""> = {};
    if (input.action === "approve") {
      set.approvedAt = now;
    } else if (input.action === "process") {
      set.processingAt = now;
    } else if (input.action === "fail") {
      set.failedAt = now;
      set.failureReason = input.failureReason;
    } else if (input.action === "retry") {
      set.approvedAt = now;
      unset.failedAt = "";
      unset.failureReason = "";
    } else if (input.action === "reopen") {
      unset.approvedAt = "";
    }

    const statusEvent = {
      status: transition.to,
      action: input.action,
      at: now,
      by: user._id,
      ...(input.action === "fail" ? { note: input.failureReason } : {}),
    };
    const update = {
      $set: set,
      $push: { statusHistory: statusEvent },
      ...(Object.keys(unset).length > 0 ? { $unset: unset } : {}),
    };

    const updated = await PayrollModel.findOneAndUpdate(
      { _id: id, companyId: user._id, status: transition.from },
      update,
      { new: true, runValidators: true },
    ).lean();
    if (!updated) {
      throw new ApiError(
        409,
        "Payroll status changed before this action completed. Reload and try again.",
        "TRANSITION_CONFLICT",
      );
    }

    return NextResponse.json({
      payroll: serializePayrollDetail(updated),
      notice: ACTION_NOTICES[input.action],
    });
  });
}
