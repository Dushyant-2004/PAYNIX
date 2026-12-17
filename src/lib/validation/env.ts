import "server-only";
import { z } from "zod";

const environmentSchema = z.object({
  MONGODB_URI: z.string().min(1, "MONGODB_URI is required."),
  SESSION_SECRET: z
    .string()
    .min(32, "SESSION_SECRET must contain at least 32 characters."),
  NEXT_PUBLIC_APP_URL: z.string().url().optional(),
});

export function getEnvironment() {
  return environmentSchema.parse(process.env);
}
