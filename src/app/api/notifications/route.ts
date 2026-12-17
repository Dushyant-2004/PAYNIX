import { NextResponse } from "next/server";
import { apiHandler } from "@/lib/api/api-handler";
import { getPagination } from "@/lib/api/request";
import { requireAuthenticatedUser } from "@/lib/auth/authorization";
import { connectToDatabase } from "@/lib/db/mongodb";
import { NotificationModel } from "@/lib/db/models/notification.model";

export const runtime = "nodejs";

export function GET(request: Request) {
  return apiHandler(async () => {
    const user = await requireAuthenticatedUser();
    await connectToDatabase();
    const { page, limit, skip } = getPagination(new URL(request.url));
    const filter = { userId: user._id };
    const [items, total] = await Promise.all([
      NotificationModel.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      NotificationModel.countDocuments(filter),
    ]);

    return NextResponse.json({
      items: items.map((item) => ({
        id: item._id.toString(),
        title: item.title,
        message: item.message,
        isRead: item.isRead,
        createdAt: item.createdAt.toISOString(),
      })),
      pagination: { page, limit, total },
    });
  });
}
