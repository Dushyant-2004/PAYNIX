import { NextResponse } from "next/server";
import {
  decodeEventLog,
  decodeFunctionData,
  getAddress,
  isAddress,
  type Hex,
} from "viem";
import { ApiError } from "@/lib/api/api-error";
import { apiHandler } from "@/lib/api/api-handler";
import { assertObjectId, readJsonBody } from "@/lib/api/request";
import { requireOnboardedUser } from "@/lib/auth/authorization";
import { connectToDatabase } from "@/lib/db/mongodb";
import { PayrollModel } from "@/lib/db/models/payroll.model";
import { confidentialPayrollAbi } from "@/lib/fhevm/config";
import { createBscTestnetClient, getFhevmServerConfig } from "@/lib/fhevm/server";
import {
  derivePayrollId,
  deriveRecipientMetadataHash,
} from "@/lib/payroll/confidential";
import { serializePayrollDetail } from "@/lib/payroll/presentation";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { requireSameOrigin } from "@/lib/security/request";
import { fhevmCommitmentConfirmationSchema } from "@/lib/validation/schemas";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

export function POST(request: Request, context: RouteContext) {
  return apiHandler(async () => {
    requireSameOrigin(request);
    const user = await requireOnboardedUser();
    await enforceRateLimit(
      request,
      "payroll-commitment",
      5,
      60_000,
      user._id.toString(),
    );
    if (
      !user.walletAddress ||
      user.walletChainId !== 97 ||
      !/^0x[a-fA-F0-9]{40}$/.test(user.walletAddress)
    ) {
      throw new ApiError(
        409,
        "Verify a BNB Smart Chain Testnet wallet before committing payroll.",
        "VERIFIED_WALLET_REQUIRED",
      );
    }

    const { id } = await context.params;
    assertObjectId(id);
    const parsed = fhevmCommitmentConfirmationSchema.safeParse(
      await readJsonBody(request),
    );
    if (!parsed.success) {
      throw new ApiError(
        400,
        "Check the encrypted payroll transaction details and try again.",
        "VALIDATION_ERROR",
      );
    }
    const input = parsed.data;

    await connectToDatabase();
    const payroll = await PayrollModel.findOne({
      _id: id,
      companyId: user._id,
    }).lean();
    if (!payroll) {
      throw new ApiError(404, "Payroll record not found.", "NOT_FOUND");
    }
    const existing = (payroll.fhevmCommitments ?? []).find(
      (item) => item.transactionHash.toLowerCase() === input.transactionHash,
    );
    if (existing) {
      if (
        existing.payrollVersion !== input.payrollVersion ||
        existing.intentNonce.toLowerCase() !== input.intentNonce ||
        existing.recipientMetadataHash.toLowerCase() !==
          input.recipientMetadataHash
      ) {
        throw new ApiError(
          409,
          "The transaction hash was already recorded with different commitment metadata.",
          "COMMITMENT_REPLAY_CONFLICT",
        );
      }
      return NextResponse.json({
        payroll: serializePayrollDetail(payroll),
        replayed: true,
        notice: "This on-chain commitment is already recorded.",
      });
    }
    if (payroll.status !== "draft") {
      throw new ApiError(
        409,
        "Only a payroll draft can receive an encrypted commitment.",
        "INVALID_PAYROLL_STATUS",
      );
    }
    const expectedVersion = (payroll.fhevmCommitments?.length ?? 0) + 1;
    if (input.payrollVersion !== expectedVersion) {
      throw new ApiError(
        409,
        "This payroll version has changed. Reload the payroll and try again.",
        "COMMITMENT_VERSION_CONFLICT",
      );
    }

    const employeeAddresses = (payroll.items ?? []).map((item) => {
      if (!isAddress(item.walletAddress)) {
        throw new ApiError(
          400,
          "Every employee must have a valid wallet address before committing payroll.",
          "INVALID_EMPLOYEE_WALLET",
        );
      }
      return getAddress(item.walletAddress);
    });
    if (
      employeeAddresses.length !== payroll.employeeIds.length ||
      new Set(employeeAddresses.map((address) => address.toLowerCase())).size !==
        employeeAddresses.length
    ) {
      throw new ApiError(
        400,
        "Payroll employees must have unique, verified wallet addresses.",
        "INVALID_EMPLOYEE_WALLET",
      );
    }

    const payrollId = derivePayrollId(id);
    const expectedMetadataHash = deriveRecipientMetadataHash({
      payrollId,
      payrollVersion: expectedVersion,
      periodStart: payroll.periodStart ?? "",
      periodEnd: payroll.periodEnd ?? "",
      payDate: payroll.payDate ?? "",
      currency: payroll.currency ?? "USD",
      employeeAddresses,
    });
    if (expectedMetadataHash !== input.recipientMetadataHash) {
      throw new ApiError(
        409,
        "Encrypted commitment metadata does not match this payroll.",
        "COMMITMENT_METADATA_MISMATCH",
      );
    }

    const config = getFhevmServerConfig();
    const client = createBscTestnetClient(config.rpcUrl);
    const txHash = input.transactionHash as Hex;
    let receipt;
    let transaction;
    try {
      [receipt, transaction] = await Promise.all([
        client.getTransactionReceipt({ hash: txHash }),
        client.getTransaction({ hash: txHash }),
      ]);
    } catch {
      throw new ApiError(
        502,
        "Unable to verify the transaction on BNB Smart Chain Testnet.",
        "FHEVM_RPC_UNAVAILABLE",
      );
    }

    const expectedEmployer = getAddress(user.walletAddress);
    const contractAddress = getAddress(config.contractAddress);
    if (
      receipt.status !== "success" ||
      transaction.to?.toLowerCase() !== contractAddress.toLowerCase() ||
      getAddress(transaction.from) !== expectedEmployer
    ) {
      throw new ApiError(
        400,
        "The transaction must be a successful commitment from your verified wallet.",
        "INVALID_COMMITMENT_TRANSACTION",
      );
    }

    let decoded;
    try {
      decoded = decodeFunctionData({
        abi: confidentialPayrollAbi,
        data: transaction.input,
      });
    } catch {
      throw new ApiError(
        400,
        "The transaction does not call the PAYNIX payroll commitment method.",
        "INVALID_COMMITMENT_TRANSACTION",
      );
    }
    if (decoded.functionName !== "recordPayrollCommitment") {
      throw new ApiError(
        400,
        "The transaction does not call the PAYNIX payroll commitment method.",
        "INVALID_COMMITMENT_TRANSACTION",
      );
    }
    const [
      callPayrollId,
      callVersion,
      callNonce,
      callMetadataHash,
      callEmployeeAddresses,
    ] = decoded.args;
    if (
      callPayrollId.toLowerCase() !== payrollId.toLowerCase() ||
      Number(callVersion) !== expectedVersion ||
      callNonce.toLowerCase() !== input.intentNonce ||
      callMetadataHash.toLowerCase() !== expectedMetadataHash.toLowerCase() ||
      callEmployeeAddresses.length !== employeeAddresses.length ||
      callEmployeeAddresses.some(
        (address, index) =>
          getAddress(address).toLowerCase() !==
          employeeAddresses[index].toLowerCase(),
      )
    ) {
      throw new ApiError(
        400,
        "The confirmed transaction does not match the stored payroll.",
        "COMMITMENT_TRANSACTION_MISMATCH",
      );
    }

    const event = receipt.logs
      .filter(
        (log) =>
          log.address.toLowerCase() === contractAddress.toLowerCase(),
      )
      .flatMap((log) => {
        try {
          const decodedEvent = decodeEventLog({
            abi: confidentialPayrollAbi,
            data: log.data,
            topics: log.topics,
            strict: true,
          });
          return decodedEvent.eventName === "PayrollCommitted"
            ? [decodedEvent.args]
            : [];
        } catch {
          return [];
        }
      })
      .find(
        (args) =>
          args.payrollId.toLowerCase() === payrollId.toLowerCase() &&
          Number(args.payrollVersion) === expectedVersion,
      );
    if (!event) {
      throw new ApiError(
        400,
        "The transaction receipt does not contain a matching payroll commitment event.",
        "COMMITMENT_EVENT_MISSING",
      );
    }

    let commitmentId: Hex;
    let commitment;
    try {
      commitmentId = await client.readContract({
        address: contractAddress,
        abi: confidentialPayrollAbi,
        functionName: "getCommitmentId",
        args: [expectedEmployer, payrollId, BigInt(expectedVersion)],
      });
      if (
        commitmentId ===
        "0x0000000000000000000000000000000000000000000000000000000000000000"
      ) {
        throw new Error("Missing commitment.");
      }
      commitment = await client.readContract({
        address: contractAddress,
        abi: confidentialPayrollAbi,
        functionName: "getCommitment",
        args: [commitmentId],
      });
    } catch {
      throw new ApiError(
        502,
        "Unable to verify the payroll commitment on chain.",
        "FHEVM_RPC_UNAVAILABLE",
      );
    }

    if (
      commitment.employer.toLowerCase() !== expectedEmployer.toLowerCase() ||
      Number(commitment.payrollVersion) !== expectedVersion ||
      commitment.employeeCount !== employeeAddresses.length ||
      commitment.payrollId.toLowerCase() !== payrollId.toLowerCase() ||
      commitment.recipientMetadataHash.toLowerCase() !==
        expectedMetadataHash.toLowerCase() ||
      commitment.intentNonce.toLowerCase() !== input.intentNonce
    ) {
      throw new ApiError(
        400,
        "The on-chain commitment metadata does not match this payroll.",
        "COMMITMENT_STATE_MISMATCH",
      );
    }
    if (
      event.commitmentId.toLowerCase() !== commitmentId.toLowerCase() ||
      event.employer.toLowerCase() !== expectedEmployer.toLowerCase() ||
      event.employeeCount !== employeeAddresses.length ||
      event.recipientMetadataHash.toLowerCase() !==
        expectedMetadataHash.toLowerCase() ||
      event.intentNonce.toLowerCase() !== input.intentNonce
    ) {
      throw new ApiError(
        400,
        "The commitment event does not match the confirmed payroll.",
        "COMMITMENT_EVENT_MISMATCH",
      );
    }

    const confirmedAt = new Date();
    const saved = await PayrollModel.findOneAndUpdate(
      {
        _id: id,
        companyId: user._id,
        "fhevmCommitments.transactionHash": { $ne: input.transactionHash },
        "fhevmCommitments.payrollVersion": { $ne: expectedVersion },
      },
      {
        $push: {
          fhevmCommitments: {
            chainId: 97,
            contractAddress: contractAddress.toLowerCase(),
            commitmentId: commitmentId.toLowerCase(),
            payrollId: payrollId.toLowerCase(),
            payrollVersion: expectedVersion,
            recipientMetadataHash: expectedMetadataHash.toLowerCase(),
            intentNonce: input.intentNonce,
            transactionHash: input.transactionHash,
            blockNumber: Number(receipt.blockNumber),
            employerAddress: expectedEmployer.toLowerCase(),
            employeeAddresses: employeeAddresses.map((address) =>
              address.toLowerCase(),
            ),
            confirmedAt,
          },
        },
      },
      { new: true, runValidators: true },
    ).lean();
    if (!saved) {
      throw new ApiError(
        409,
        "This payroll version was committed concurrently. Reload the payroll.",
        "COMMITMENT_VERSION_CONFLICT",
      );
    }

    return NextResponse.json({
      payroll: serializePayrollDetail(saved),
      notice: "Encrypted payroll commitment confirmed on BNB Smart Chain Testnet.",
    });
  });
}
