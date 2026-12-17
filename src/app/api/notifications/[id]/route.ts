import { NextResponse } from "next/server";
import { ApiError } from "@/lib/api/api-error";
import { apiHandler } from "@/lib/api/api-handler";
import { assertObjectId, readJsonBody } from "@/lib/api/request";
import { requireAuthenticatedUser } from "@/lib/auth/authorization";
import { connectToDatabase } from "@/lib/db/mongodb";
import { NotificationModel } from "@/lib/db/models/notification.model";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { requireSameOrigin } from "@/lib/security/request";
import { notificationPatchSchema } from "@/lib/validation/schemas";

export const runtime = "nodejs";

export function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return apiHandler(async () => {
    requireSameOrigin(request);
    enforceRateLimit(request, "notification-update", 30);
    const user = await requireAuthenticatedUser();
    const { id } = await context.params;
    assertObjectId(id);
    const parsed = notificationPatchSchema.safeParse(await readJsonBody(request));
    if (!parsed.success) {
      throw new ApiError(400, "Provide a valid read status.", "VALIDATION_ERROR");
    }

    await connectToDatabase();
    const notification = await NotificationModel.findOneAndUpdate(
      { _id: id, userId: user._id },
      { $set: parsed.data },
      { new: true, runValidators: true },
    ).select("_id title message isRead createdAt");
    if (!notification) {
      return NextResponse.json(
        { error: { code: "NOT_FOUND", message: "Notification not found." } },
        { status: 404 },
      );
    }

    return NextResponse.json({
      notification: {
        id: notification._id.toString(),
        title: notification.title,
        message: notification.message,
        isRead: notification.isRead,
        createdAt: notification.createdAt.toISOString(),
      },
    });
  });
}
