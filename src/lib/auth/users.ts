import "server-only";
import { isDuplicateKeyError } from "@/lib/api/request";
import { connectToDatabase } from "@/lib/db/mongodb";
import { UserModel, type UserRecord } from "@/lib/db/models/user.model";

export async function findOrCreateEmailUser(email: string, name?: string) {
  await connectToDatabase();
  const existing = await UserModel.findOne({ email });
  if (existing) return existing;

  const fallbackName = email.split("@")[0].slice(0, 80) || "PAYNIX user";
  try {
    return await UserModel.create({ email, name: (name?.trim() || fallbackName).slice(0, 80) });
  } catch (error) {
    if (!isDuplicateKeyError(error)) throw error;
    const user = await UserModel.findOne({ email });
    if (!user) throw error;
    return user;
  }
}

export type EmailUser = UserRecord;
