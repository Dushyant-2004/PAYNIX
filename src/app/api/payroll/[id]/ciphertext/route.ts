import { NextResponse } from "next/server";
import { getAddress, type Address, type Hex } from "viem";
import { ApiError } from "@/lib/api/api-error";
import { apiHandler } from "@/lib/api/api-handler";
import { assertObjectId } from "@/lib/api/request";
import { requireOnboardedUser } from "@/lib/auth/authorization";
import { connectToDatabase } from "@/lib/db/mongodb";
import { PayrollModel } from "@/lib/db/models/payroll.model";
import { confidentialPayrollAbi } from "@/lib/fhevm/config";
import { createBscTestnetClient, getFhevmServerConfig } from "@/lib/fhevm/server";
import { enforceRateLimit } from "@/lib/security/rate-limit";

export const runtime = "nodejs";

export function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return apiHandler(async () => {
    const user = await requireOnboardedUser();
    await enforceRateLimit(
      request,
      "payroll-ciphertext",
      20,
      60_000,
      user._id.toString(),
    );
    if (
      user.walletChainId !== 97 ||
      !user.walletAddress ||
      !/^0x[a-fA-F0-9]{40}$/.test(user.walletAddress)
    ) {
      throw new ApiError(
        409,
        "Verify a BNB Smart Chain Testnet wallet to decrypt payroll.",
        "VERIFIED_WALLET_REQUIRED",
      );
    }

    const { id } = await context.params;
    assertObjectId(id);
    await connectToDatabase();
    const walletAddress = user.walletAddress.toLowerCase();
    const payroll = await PayrollModel.findOne({
      _id: id,
      $or: [
        { companyId: user._id },
        {
          "items.walletAddress": {
            $regex: `^${walletAddress}$`,
            $options: "i",
          },
        },
      ],
    }).lean();
    const latest = payroll?.fhevmCommitments?.at(-1);
    if (!payroll || !latest) {
      throw new ApiError(404, "Encrypted payroll record not found.", "NOT_FOUND");
    }

    const isEmployer = payroll.companyId.toString() === user._id.toString();
    const isEmployee = latest.employeeAddresses.some(
      (address) => address.toLowerCase() === walletAddress,
    );
    if (!isEmployer && !isEmployee) {
      throw new ApiError(404, "Encrypted payroll record not found.", "NOT_FOUND");
    }

    const config = getFhevmServerConfig();
    if (
      config.contractAddress.toLowerCase() !==
      latest.contractAddress.toLowerCase()
    ) {
      throw new ApiError(
        409,
        "The configured contract address differs from this payroll commitment.",
        "FHEVM_CONTRACT_MISMATCH",
      );
    }
    const client = createBscTestnetClient(config.rpcUrl);
    const commitmentId = latest.commitmentId as Hex;
    let handle: Hex;
    try {
      if (isEmployer) {
        const commitment = await client.readContract({
          address: config.contractAddress as Address,
          abi: confidentialPayrollAbi,
          functionName: "getCommitment",
          args: [commitmentId],
        });
        if (
          commitment.employer.toLowerCase() !==
            latest.employerAddress.toLowerCase() ||
          commitment.payrollId.toLowerCase() !== latest.payrollId.toLowerCase()
        ) {
          throw new ApiError(
            502,
            "The stored payroll commitment no longer matches chain state.",
            "COMMITMENT_STATE_MISMATCH",
          );
        }
        handle = commitment.totalAmount;
      } else {
        handle = await client.readContract({
          address: config.contractAddress as Address,
          abi: confidentialPayrollAbi,
          functionName: "getEmployeeAmount",
          args: [commitmentId, getAddress(walletAddress)],
        });
      }
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(
        502,
        "Unable to load the encrypted payroll handle from chain.",
        "FHEVM_RPC_UNAVAILABLE",
      );
    }

    return NextResponse.json(
      {
        role: isEmployer ? "employer" : "employee",
        handle,
        ownerAddress: walletAddress,
        contractAddress: latest.contractAddress,
        chainId: 97,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  });
}
