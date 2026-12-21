import "server-only";
import { z } from "zod";

const optionalUrl = z.preprocess(
  (value) => (value === "" ? undefined : value),
  z.string().url().optional(),
);
const optionalAddress = z.preprocess(
  (value) => (value === "" ? undefined : value),
  z
    .string()
    .regex(/^0x[a-fA-F0-9]{40}$/)
    .transform((value) => value.toLowerCase())
    .optional(),
);

const environmentSchema = z.object({
  MONGODB_URI: z.string().min(1, "MONGODB_URI is required."),
  SESSION_SECRET: z
    .string()
    .min(32, "SESSION_SECRET must contain at least 32 characters."),
  SESSION_IDLE_TIMEOUT_SECONDS: z.string().optional(),
  TRUSTED_DEVICE_TTL_SECONDS: z.string().optional(),
  TRUSTED_PROXY_HOPS: z.string().optional(),
  NEXT_PUBLIC_APP_URL: z.string().url().optional(),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.string().optional(),
  SMTP_SECURE: z.string().optional(),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  SMTP_FROM: z.string().optional(),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  GOOGLE_REDIRECT_URI: z.string().optional(),
  FHEVM_CONTRACT_ADDRESS: optionalAddress,
  BSC_TESTNET_RPC_URL: optionalUrl,
  SEPOLIA_RPC_URL: optionalUrl,
});

export function getEnvironment() {
  return environmentSchema.parse(process.env);
}
