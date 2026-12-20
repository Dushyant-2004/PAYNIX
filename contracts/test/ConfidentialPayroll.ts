import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { network } from "hardhat";
import {
  encodeAbiParameters,
  keccak256,
  parseAbi,
  parseEventLogs,
  stringToHex,
  zeroAddress,
  zeroHash,
  type Address,
  type Hex,
} from "viem";

const USD_SCALE = 100_000_000n;
const MAX_EMPLOYEE_AMOUNT_SCALED = 10n ** 20n - 1n;
const MAX_PAYROLL_TOTAL_SCALED = 10n ** 22n - 1n;
const MAX_EMPLOYEES = 100n;
const UINT64_MAX = 2n ** 64n - 1n;
const UINT128_MAX = 2n ** 128n - 1n;
const MAX_REALISTIC_TOTAL = MAX_EMPLOYEES * MAX_EMPLOYEE_AMOUNT_SCALED;
const INPUTS_PER_PROOF = 16;

const aclAbi = parseAbi([
  "function isAllowed(bytes32 handle, address account) view returns (bool)",
  "function isAllowedForDecryption(bytes32 handle) view returns (bool)",
]);

function bytes32(label: string): Hex {
  return keccak256(stringToHex(label));
}

function syntheticAddress(index: number): Address {
  return `0x${index.toString(16).padStart(40, "0")}` as Address;
}

function describeError(error: unknown, seen = new Set<unknown>()): string {
  if (error === null || error === undefined) return "";
  if (typeof error === "string") return error;
  if (typeof error !== "object") return String(error);
  if (seen.has(error)) return "";
  seen.add(error);

  const record = error as Record<string, unknown>;
  const parts: string[] = [];
  for (const key of ["name", "message", "shortMessage", "details", "errorName", "reason", "data", "selector"]) {
    const value = record[key];
    if (value === undefined) continue;
    if (typeof value === "string") {
      parts.push(value);
    } else {
      try {
        parts.push(JSON.stringify(value));
      } catch {
        parts.push(String(value));
      }
    }
  }
  if (record.cause !== undefined) {
    parts.push(describeError(record.cause, seen));
  }
  return parts.filter(Boolean).join(" | ");
}

function findDecodedRevert(error: unknown): { errorName?: string; args?: readonly unknown[] } | undefined {
  let current: unknown = error;
  const seen = new Set<unknown>();
  while (current !== null && typeof current === "object" && !seen.has(current)) {
    seen.add(current);
    const record = current as Record<string, unknown>;
    const data = record.data;
    if (data !== null && typeof data === "object" && "errorName" in (data as object)) {
      return data as { errorName?: string; args?: readonly unknown[] };
    }
    if (typeof record.errorName === "string") {
      return record as { errorName?: string; args?: readonly unknown[] };
    }
    current = record.cause;
  }
  return undefined;
}

void describe("ConfidentialPayroll", async function () {
  const connection = await network.create();
  const { fhevm, viem, networkHelpers } = connection;
  const publicClient = await viem.getPublicClient();
  // Raise the local block limit so max-employee payroll commitments can be measured and tested.
  await networkHelpers.setBlockGasLimit(200_000_000n);
  const wallets = await viem.getWalletClients();
  const employer = wallets[0]!;
  const employeeA = wallets[1]!;
  const employeeB = wallets[2]!;
  const outsider = wallets[3]!;
  const otherEmployer = wallets[4]!;

  async function deployContract() {
    return viem.deployContract("ConfidentialPayroll");
  }

  async function encryptAmounts(contractAddress: Address, userAddress: Address, amounts: readonly bigint[]) {
    const handles: Hex[] = [];
    const inputProofs: Hex[] = [];
    for (let start = 0; start < amounts.length; start += INPUTS_PER_PROOF) {
      const chunk = amounts.slice(start, start + INPUTS_PER_PROOF);
      const result = await fhevm.client.encryptValues({
        values: chunk.map((value) => ({ type: "euint128", value })),
        contractAddress,
        userAddress,
      });
      handles.push(...(result.encryptedValues as readonly Hex[]));
      inputProofs.push(result.inputProof as Hex);
    }
    return {
      handles,
      inputProofs,
      proofHashes: inputProofs.map((proof) => keccak256(proof)),
    };
  }

  async function decryptFor(contractAddress: Address, handle: Hex, userAddress: Address): Promise<bigint> {
    return fhevm.helpers.decryptUint128({
      euint128: handle,
      contractAddress,
      userAddress,
    });
  }

  async function expectCustomError(
    action: () => Promise<unknown>,
    errorName: string,
    expectedArgs?: readonly unknown[],
  ): Promise<void> {
    let thrown: unknown;
    try {
      await action();
    } catch (error) {
      thrown = error;
    }
    assert.ok(thrown !== undefined, `expected revert with ${errorName}`);
    const text = describeError(thrown);
    assert.match(text, new RegExp(`\\b${errorName}\\b`), `expected ${errorName}, got: ${text}`);
    if (expectedArgs !== undefined) {
      const decoded = findDecodedRevert(thrown);
      if (decoded?.args !== undefined) {
        const normalize = (value: unknown) =>
          typeof value === "string" && /^0x[0-9a-fA-F]{40}$/.test(value) ? value.toLowerCase() : value;
        assert.deepEqual([...decoded.args].map(normalize), [...expectedArgs].map(normalize));
      }
    }
  }

  async function expectFailure(action: () => Promise<unknown>, pattern: RegExp): Promise<void> {
    let thrown: unknown;
    try {
      await action();
    } catch (error) {
      thrown = error;
    }
    assert.ok(thrown !== undefined, `expected failure matching ${String(pattern)}`);
    const text = describeError(thrown);
    assert.match(text, pattern, `unexpected failure: ${text}`);
  }

  async function expectDecryptDenied(contractAddress: Address, handle: Hex, userAddress: Address): Promise<void> {
    let thrown: unknown;
    try {
      await decryptFor(contractAddress, handle, userAddress);
    } catch (error) {
      thrown = error;
    }
    assert.ok(thrown !== undefined, `expected decryption by ${userAddress} to be denied`);
    const text = describeError(thrown);
    assert.match(text, /AclUserDecryptionError|not authorized|not allowed/i, `unexpected denial: ${text}`);
  }

  async function aclAddressFor(contractAddress: Address): Promise<Address> {
    const config = await fhevm.getCoprocessorConfig(contractAddress);
    return config.ACLAddress as Address;
  }

  async function isAllowed(contractAddress: Address, handle: Hex, account: Address): Promise<boolean> {
    return publicClient.readContract({
      address: await aclAddressFor(contractAddress),
      abi: aclAbi,
      functionName: "isAllowed",
      args: [handle, account],
    });
  }

  async function isAllowedForDecryption(contractAddress: Address, handle: Hex): Promise<boolean> {
    return publicClient.readContract({
      address: await aclAddressFor(contractAddress),
      abi: aclAbi,
      functionName: "isAllowedForDecryption",
      args: [handle],
    });
  }

  void it("records a batched encrypted payroll commitment with metadata and correct total", async function () {
    const contract = await deployContract();
    const payrollId = bytes32("payroll-basic");
    const intentNonce = bytes32("nonce-basic");
    const metadataHash = bytes32("metadata-basic");
    const amountA = 12_550_000_000n; // $125.50 at 1e8 scale
    const amountB = 7_525_000_000n; // $75.25 at 1e8 scale
    const total = amountA + amountB;

    const employees = [employeeA.account.address, employeeB.account.address];
    const encrypted = await encryptAmounts(contract.address, employer.account.address, [amountA, amountB]);
    const txHash = await contract.write.recordPayrollCommitment([
      payrollId,
      1n,
      intentNonce,
      metadataHash,
      employees,
      encrypted.handles,
      encrypted.inputProofs,
    ]);
    const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
    const chainId = BigInt(await publicClient.getChainId());
    const expectedCommitmentId = keccak256(
      encodeAbiParameters(
        [{ type: "uint256" }, { type: "address" }, { type: "address" }, { type: "bytes32" }, { type: "uint64" }],
        [chainId, contract.address, employer.account.address, payrollId, 1n],
      ),
    );

    const commitmentId = await contract.read.getCommitmentId([employer.account.address, payrollId, 1n]);
    assert.equal(commitmentId, expectedCommitmentId);
    assert.notEqual(commitmentId, zeroHash);
    assert.equal(await contract.read.isPayrollVersionCommitted([employer.account.address, payrollId, 1n]), true);
    assert.equal(await contract.read.isIntentNonceUsed([employer.account.address, intentNonce]), true);
    assert.equal(
      await contract.read.isInputProofUsed([employer.account.address, encrypted.proofHashes[0]!]),
      true,
    );
    assert.equal(await contract.read.isPayrollVersionCommitted([employer.account.address, payrollId, 2n]), false);

    const commitment = await contract.read.getCommitment([commitmentId]);
    assert.equal(commitment.employer.toLowerCase(), employer.account.address.toLowerCase());
    assert.equal(commitment.payrollVersion, 1n);
    assert.equal(commitment.employeeCount, 2);
    assert.equal(commitment.payrollId, payrollId);
    assert.equal(commitment.recipientMetadataHash, metadataHash);
    assert.equal(commitment.intentNonce, intentNonce);
    assert.ok(commitment.committedAt > 0n);
    assert.notEqual(commitment.totalAmount, zeroHash);
    assert.notEqual(commitment.totalAmount, encrypted.handles[0]);
    assert.notEqual(commitment.totalAmount, encrypted.handles[1]);

    const employeeAHandle = await contract.read.getEmployeeAmount([commitmentId, employeeA.account.address]);
    const employeeBHandle = await contract.read.getEmployeeAmount([commitmentId, employeeB.account.address]);
    assert.equal(employeeAHandle, encrypted.handles[0]);
    assert.equal(employeeBHandle, encrypted.handles[1]);
    assert.notEqual(employeeAHandle, employeeBHandle);

    const parsedLogs = parseEventLogs({
      abi: contract.abi,
      eventName: "PayrollCommitted",
      logs: receipt.logs,
    });
    assert.equal(parsedLogs.length, 1);
    const eventArgs = parsedLogs[0]!.args as {
      commitmentId: Hex;
      employer: Address;
      payrollId: Hex;
      payrollVersion: bigint;
      employeeCount: number;
      committedAt: bigint;
      recipientMetadataHash: Hex;
      intentNonce: Hex;
    };
    const block = await publicClient.getBlock({ blockNumber: receipt.blockNumber });
    assert.equal(eventArgs.commitmentId, commitmentId);
    assert.equal(eventArgs.employer.toLowerCase(), employer.account.address.toLowerCase());
    assert.equal(eventArgs.payrollId, payrollId);
    assert.equal(eventArgs.payrollVersion, 1n);
    assert.equal(eventArgs.employeeCount, 2);
    assert.equal(eventArgs.committedAt, block.timestamp);
    assert.equal(eventArgs.recipientMetadataHash, metadataHash);
    assert.equal(eventArgs.intentNonce, intentNonce);

    assert.equal(
      await decryptFor(contract.address, commitment.totalAmount, employer.account.address),
      total,
    );
    assert.equal(
      await decryptFor(contract.address, employeeAHandle, employeeA.account.address),
      amountA,
    );
    assert.equal(
      await decryptFor(contract.address, employeeBHandle, employeeB.account.address),
      amountB,
    );
  });

  void it("enforces employer total-only and employee own-salary-only ACL access", async function () {
    const contract = await deployContract();
    const payrollId = bytes32("payroll-acl");
    const intentNonce = bytes32("nonce-acl");
    const metadataHash = bytes32("metadata-acl");
    const amountA = 21_000_000_000n;
    const amountB = 34_500_000_000n;
    const employees = [employeeA.account.address, employeeB.account.address];
    const encrypted = await encryptAmounts(contract.address, employer.account.address, [amountA, amountB]);

    await contract.write.recordPayrollCommitment([
      payrollId,
      1n,
      intentNonce,
      metadataHash,
      employees,
      encrypted.handles,
      encrypted.inputProofs,
    ]);

    const commitmentId = await contract.read.getCommitmentId([employer.account.address, payrollId, 1n]);
    const commitment = await contract.read.getCommitment([commitmentId]);
    const totalHandle = commitment.totalAmount;
    const amountAHandle = await contract.read.getEmployeeAmount([commitmentId, employeeA.account.address]);
    const amountBHandle = await contract.read.getEmployeeAmount([commitmentId, employeeB.account.address]);

    for (const handle of [totalHandle, amountAHandle, amountBHandle]) {
      assert.equal(await isAllowed(contract.address, handle, contract.address), true);
      assert.equal(await isAllowed(contract.address, handle, outsider.account.address), false);
      assert.equal(await isAllowedForDecryption(contract.address, handle), false);
    }

    assert.equal(await isAllowed(contract.address, totalHandle, employer.account.address), true);
    assert.equal(await isAllowed(contract.address, amountAHandle, employer.account.address), false);
    assert.equal(await isAllowed(contract.address, amountBHandle, employer.account.address), false);

    assert.equal(await isAllowed(contract.address, amountAHandle, employeeA.account.address), true);
    assert.equal(await isAllowed(contract.address, totalHandle, employeeA.account.address), false);
    assert.equal(await isAllowed(contract.address, amountBHandle, employeeA.account.address), false);

    assert.equal(await isAllowed(contract.address, amountBHandle, employeeB.account.address), true);
    assert.equal(await isAllowed(contract.address, totalHandle, employeeB.account.address), false);
    assert.equal(await isAllowed(contract.address, amountAHandle, employeeB.account.address), false);

    assert.equal(
      await decryptFor(contract.address, totalHandle, employer.account.address),
      amountA + amountB,
    );
    await expectDecryptDenied(contract.address, amountAHandle, employer.account.address);
    await expectDecryptDenied(contract.address, amountBHandle, employer.account.address);

    assert.equal(await decryptFor(contract.address, amountAHandle, employeeA.account.address), amountA);
    await expectDecryptDenied(contract.address, amountBHandle, employeeA.account.address);
    await expectDecryptDenied(contract.address, totalHandle, employeeA.account.address);

    assert.equal(await decryptFor(contract.address, amountBHandle, employeeB.account.address), amountB);
    await expectDecryptDenied(contract.address, amountAHandle, employeeB.account.address);
    await expectDecryptDenied(contract.address, totalHandle, employeeB.account.address);

    await expectDecryptDenied(contract.address, totalHandle, outsider.account.address);
    await expectDecryptDenied(contract.address, amountAHandle, outsider.account.address);
    await expectDecryptDenied(contract.address, amountBHandle, outsider.account.address);
  });

  void it("keeps single-employee total and salary ciphertext ACLs distinct", async function () {
    const contract = await deployContract();
    const payrollId = bytes32("payroll-single");
    const intentNonce = bytes32("nonce-single");
    const metadataHash = bytes32("metadata-single");
    const amount = 88_880_000_000n;
    const encrypted = await encryptAmounts(contract.address, employer.account.address, [amount]);

    await contract.write.recordPayrollCommitment([
      payrollId,
      1n,
      intentNonce,
      metadataHash,
      [employeeA.account.address],
      encrypted.handles,
      encrypted.inputProofs,
    ]);

    const commitmentId = await contract.read.getCommitmentId([employer.account.address, payrollId, 1n]);
    const commitment = await contract.read.getCommitment([commitmentId]);
    const salaryHandle = await contract.read.getEmployeeAmount([commitmentId, employeeA.account.address]);

    assert.notEqual(commitment.totalAmount, salaryHandle);
    assert.equal(await isAllowed(contract.address, commitment.totalAmount, employer.account.address), true);
    assert.equal(await isAllowed(contract.address, salaryHandle, employer.account.address), false);
    assert.equal(await isAllowed(contract.address, commitment.totalAmount, employeeA.account.address), false);
    assert.equal(await isAllowed(contract.address, salaryHandle, employeeA.account.address), true);

    assert.equal(await decryptFor(contract.address, commitment.totalAmount, employer.account.address), amount);
    assert.equal(await decryptFor(contract.address, salaryHandle, employeeA.account.address), amount);
    await expectDecryptDenied(contract.address, salaryHandle, employer.account.address);
    await expectDecryptDenied(contract.address, commitment.totalAmount, employeeA.account.address);
  });

  void it("rejects a replayed intent nonce for the same employer but allows it for another employer", async function () {
    const contract = await deployContract();
    const payrollA = bytes32("nonce-replay-a");
    const payrollB = bytes32("nonce-replay-b");
    const intentNonce = bytes32("shared-nonce");
    const metadataHash = bytes32("metadata-nonce");
    const encrypted = await encryptAmounts(contract.address, employer.account.address, [15_000_000_000n]);

    await contract.write.recordPayrollCommitment([
      payrollA,
      1n,
      intentNonce,
      metadataHash,
      [employeeA.account.address],
      encrypted.handles,
      encrypted.inputProofs,
    ]);

    await expectCustomError(
      () =>
        contract.write.recordPayrollCommitment([
          payrollB,
          1n,
          intentNonce,
          metadataHash,
          [employeeA.account.address],
          encrypted.handles,
          encrypted.inputProofs,
        ]),
      "IntentNonceAlreadyUsed",
      [employer.account.address, intentNonce],
    );

    assert.equal(await contract.read.getCommitmentId([employer.account.address, payrollB, 1n]), zeroHash);
    assert.equal(await contract.read.isPayrollVersionCommitted([employer.account.address, payrollB, 1n]), false);
    assert.equal(await contract.read.isIntentNonceUsed([employer.account.address, intentNonce]), true);
    assert.equal(await contract.read.isInputProofUsed([employer.account.address, encrypted.proofHashes[0]!]), true);

    const other = await viem.getContractAt("ConfidentialPayroll", contract.address, {
      client: { wallet: otherEmployer },
    });
    const otherEncrypted = await encryptAmounts(contract.address, otherEmployer.account.address, [17_000_000_000n]);
    await other.write.recordPayrollCommitment([
      payrollA,
      1n,
      intentNonce,
      metadataHash,
      [employeeB.account.address],
      otherEncrypted.handles,
      otherEncrypted.inputProofs,
    ]);

    const employerCommitmentId = await contract.read.getCommitmentId([employer.account.address, payrollA, 1n]);
    const otherCommitmentId = await contract.read.getCommitmentId([otherEmployer.account.address, payrollA, 1n]);
    assert.notEqual(employerCommitmentId, zeroHash);
    assert.notEqual(otherCommitmentId, zeroHash);
    assert.notEqual(employerCommitmentId, otherCommitmentId);
    assert.equal(await contract.read.isIntentNonceUsed([otherEmployer.account.address, intentNonce]), true);
    const otherCommitment = await contract.read.getCommitment([otherCommitmentId]);
    assert.equal(
      await decryptFor(contract.address, otherCommitment.totalAmount, otherEmployer.account.address),
      17_000_000_000n,
    );
  });

  void it("rejects duplicate payroll ID and version without consuming the fresh nonce or proof", async function () {
    const contract = await deployContract();
    const payrollId = bytes32("payroll-dup-version");
    const nonce1 = bytes32("nonce-dup-1");
    const nonce2 = bytes32("nonce-dup-2");
    const metadataHash = bytes32("metadata-dup");
    const encrypted1 = await encryptAmounts(contract.address, employer.account.address, [11_000_000_000n]);
    const encrypted2 = await encryptAmounts(contract.address, employer.account.address, [22_000_000_000n]);

    await contract.write.recordPayrollCommitment([
      payrollId,
      2n,
      nonce1,
      metadataHash,
      [employeeA.account.address],
      encrypted1.handles,
      encrypted1.inputProofs,
    ]);
    const commitmentId = await contract.read.getCommitmentId([employer.account.address, payrollId, 2n]);

    await expectCustomError(
      () =>
        contract.write.recordPayrollCommitment([
          payrollId,
          2n,
          nonce2,
          metadataHash,
          [employeeA.account.address],
          encrypted2.handles,
          encrypted2.inputProofs,
        ]),
      "PayrollVersionAlreadyCommitted",
      [employer.account.address, payrollId, 2n, commitmentId],
    );

    assert.equal(await contract.read.getCommitmentId([employer.account.address, payrollId, 2n]), commitmentId);
    assert.equal(await contract.read.isIntentNonceUsed([employer.account.address, nonce2]), false);
    assert.equal(
      await contract.read.isInputProofUsed([employer.account.address, encrypted2.proofHashes[0]!]),
      false,
    );
    const original = await contract.read.getCommitment([commitmentId]);
    assert.equal(await decryptFor(contract.address, original.totalAmount, employer.account.address), 11_000_000_000n);

    await contract.write.recordPayrollCommitment([
      payrollId,
      3n,
      nonce2,
      metadataHash,
      [employeeA.account.address],
      encrypted2.handles,
      encrypted2.inputProofs,
    ]);
    const version3Id = await contract.read.getCommitmentId([employer.account.address, payrollId, 3n]);
    assert.notEqual(version3Id, zeroHash);
    assert.notEqual(version3Id, commitmentId);
    assert.equal(await contract.read.isPayrollVersionCommitted([employer.account.address, payrollId, 2n]), true);
    assert.equal(await contract.read.isPayrollVersionCommitted([employer.account.address, payrollId, 3n]), true);
    const version3 = await contract.read.getCommitment([version3Id]);
    assert.equal(await decryptFor(contract.address, version3.totalAmount, employer.account.address), 22_000_000_000n);
  });

  void it("rejects replayed old calldata and repurposed old input proofs", async function () {
    const contract = await deployContract();
    const payrollId = bytes32("payroll-old-proof");
    const nonce1 = bytes32("nonce-old-proof-1");
    const metadataHash = bytes32("metadata-old-proof");
    const encrypted = await encryptAmounts(contract.address, employer.account.address, [33_000_000_000n]);
    const proofHash = encrypted.proofHashes[0]!;

    await contract.write.recordPayrollCommitment([
      payrollId,
      1n,
      nonce1,
      metadataHash,
      [employeeA.account.address],
      encrypted.handles,
      encrypted.inputProofs,
    ]);

    await expectCustomError(
      () =>
        contract.write.recordPayrollCommitment([
          payrollId,
          1n,
          nonce1,
          metadataHash,
          [employeeA.account.address],
          encrypted.handles,
          encrypted.inputProofs,
        ]),
      "IntentNonceAlreadyUsed",
      [employer.account.address, nonce1],
    );

    await expectCustomError(
      () =>
        contract.write.recordPayrollCommitment([
          payrollId,
          2n,
          bytes32("fresh-nonce-with-old-proof"),
          metadataHash,
          [employeeA.account.address],
          encrypted.handles,
          encrypted.inputProofs,
        ]),
      "InputProofAlreadyUsed",
      [employer.account.address, proofHash],
    );

    assert.equal(await contract.read.getCommitmentId([employer.account.address, payrollId, 2n]), zeroHash);
    assert.equal(await contract.read.isIntentNonceUsed([employer.account.address, bytes32("fresh-nonce-with-old-proof")]), false);
    assert.equal(await contract.read.isInputProofUsed([employer.account.address, proofHash]), true);
  });

  void it("rejects zero-value public metadata fields without consuming replay state or proof", async function () {
    const contract = await deployContract();
    const payrollId = bytes32("payroll-validation");
    const intentNonce = bytes32("nonce-validation");
    const metadataHash = bytes32("metadata-validation");
    const encrypted = await encryptAmounts(contract.address, employer.account.address, [9_000_000_000n]);
    const employees = [employeeA.account.address];

    const call = (overrides: {
      payrollId?: Hex;
      payrollVersion?: bigint;
      intentNonce?: Hex;
      metadataHash?: Hex;
    }) =>
      contract.write.recordPayrollCommitment([
        overrides.payrollId ?? payrollId,
        overrides.payrollVersion ?? 1n,
        overrides.intentNonce ?? intentNonce,
        overrides.metadataHash ?? metadataHash,
        employees,
        encrypted.handles,
        encrypted.inputProofs,
      ]);

    await expectCustomError(() => call({ payrollId: zeroHash }), "PayrollIdRequired");
    await expectCustomError(() => call({ payrollVersion: 0n }), "PayrollVersionRequired");
    await expectCustomError(() => call({ intentNonce: zeroHash }), "IntentNonceRequired");
    await expectCustomError(() => call({ metadataHash: zeroHash }), "RecipientMetadataHashRequired");

    assert.equal(await contract.read.getCommitmentId([employer.account.address, payrollId, 1n]), zeroHash);
    assert.equal(await contract.read.isIntentNonceUsed([employer.account.address, intentNonce]), false);
    assert.equal(
      await contract.read.isInputProofUsed([employer.account.address, encrypted.proofHashes[0]!]),
      false,
    );

    await call({});
    assert.notEqual(await contract.read.getCommitmentId([employer.account.address, payrollId, 1n]), zeroHash);
    assert.equal(await contract.read.isIntentNonceUsed([employer.account.address, intentNonce]), true);
  });

  void it("rejects empty, mismatched, oversized, and proof-less employee input arrays", async function () {
    const contract = await deployContract();
    const payrollId = bytes32("payroll-array-validation");
    const nonce = bytes32("nonce-array-validation");
    const metadataHash = bytes32("metadata-array-validation");
    const dummyHandle = `0x${"0".repeat(63)}1` as Hex;
    const dummyProof = "0x01" as Hex;

    await expectCustomError(
      () =>
        contract.write.recordPayrollCommitment([
          payrollId,
          1n,
          nonce,
          metadataHash,
          [],
          [],
          [dummyProof],
        ]),
      "EmptyEmployeeList",
    );

    await expectCustomError(
      () =>
        contract.write.recordPayrollCommitment([
          payrollId,
          1n,
          nonce,
          metadataHash,
          [employeeA.account.address, employeeB.account.address],
          [dummyHandle],
          [dummyProof],
        ]),
      "ArrayLengthMismatch",
      [2n, 1n],
    );

    await expectCustomError(
      () =>
        contract.write.recordPayrollCommitment([
          payrollId,
          1n,
          nonce,
          metadataHash,
          [employeeA.account.address],
          [dummyHandle, dummyHandle],
          [dummyProof],
        ]),
      "ArrayLengthMismatch",
      [1n, 2n],
    );

    const tooManyEmployees = Array.from({ length: 101 }, (_, i) => syntheticAddress(0x2000 + i));
    const tooManyHandles = Array.from({ length: 101 }, () => dummyHandle);
    await expectCustomError(
      () =>
        contract.write.recordPayrollCommitment([
          payrollId,
          1n,
          nonce,
          metadataHash,
          tooManyEmployees,
          tooManyHandles,
          [dummyProof],
        ]),
      "TooManyEmployees",
      [101n, MAX_EMPLOYEES],
    );

    await expectCustomError(
      () =>
        contract.write.recordPayrollCommitment([
          payrollId,
          1n,
          nonce,
          metadataHash,
          [employeeA.account.address],
          [dummyHandle],
          [dummyProof, dummyProof],
        ]),
      "InvalidInputProofCount",
      [2n, 1n],
    );

    await expectCustomError(
      () =>
        contract.write.recordPayrollCommitment([
          payrollId,
          1n,
          nonce,
          metadataHash,
          [employeeA.account.address],
          [dummyHandle],
          [],
        ]),
      "InvalidInputProofCount",
      [0n, 1n],
    );

    const seventeenEmployees = Array.from({ length: 17 }, (_, i) => syntheticAddress(0x3000 + i));
    const seventeenHandles = Array.from({ length: 17 }, () => dummyHandle);
    await expectCustomError(
      () =>
        contract.write.recordPayrollCommitment([
          payrollId,
          1n,
          nonce,
          metadataHash,
          seventeenEmployees,
          seventeenHandles,
          [dummyProof],
        ]),
      "InvalidInputProofCount",
      [1n, 2n],
    );

    await expectCustomError(
      () =>
        contract.write.recordPayrollCommitment([
          payrollId,
          1n,
          nonce,
          metadataHash,
          seventeenEmployees,
          seventeenHandles,
          [dummyProof, dummyProof],
        ]),
      "DuplicateInputProof",
      [keccak256(dummyProof)],
    );

    await expectCustomError(
      () =>
        contract.write.recordPayrollCommitment([
          payrollId,
          1n,
          nonce,
          metadataHash,
          [employeeA.account.address],
          [dummyHandle],
          ["0x"],
        ]),
      "EmptyInputProof",
    );

    await expectCustomError(
      () =>
        contract.write.recordPayrollCommitment([
          payrollId,
          1n,
          nonce,
          metadataHash,
          seventeenEmployees,
          seventeenHandles,
          [dummyProof, "0x"],
        ]),
      "EmptyInputProof",
    );

    assert.equal(await contract.read.isIntentNonceUsed([employer.account.address, nonce]), false);
    assert.equal(await contract.read.isPayrollVersionCommitted([employer.account.address, payrollId, 1n]), false);
  });

  void it("rejects zero, duplicate, and missing employee entries and zero encrypted handles", async function () {
    const contract = await deployContract();
    const payrollId = bytes32("payroll-employee-validation");
    const nonce = bytes32("nonce-employee-validation");
    const metadataHash = bytes32("metadata-employee-validation");
    const dummyHandle = `0x${"0".repeat(63)}1` as Hex;
    const dummyProof = "0x01" as Hex;

    await expectCustomError(
      () =>
        contract.write.recordPayrollCommitment([
          payrollId,
          1n,
          nonce,
          metadataHash,
          [employeeA.account.address, zeroAddress],
          [dummyHandle, dummyHandle],
          [dummyProof],
        ]),
      "ZeroEmployeeAddress",
      [1n],
    );

    await expectCustomError(
      () =>
        contract.write.recordPayrollCommitment([
          payrollId,
          1n,
          nonce,
          metadataHash,
          [employeeA.account.address, employeeA.account.address],
          [dummyHandle, dummyHandle],
          [dummyProof],
        ]),
      "DuplicateEmployeeAddress",
      [employeeA.account.address],
    );

    // Missing employee wallet: fewer employees than encrypted amounts.
    await expectCustomError(
      () =>
        contract.write.recordPayrollCommitment([
          payrollId,
          1n,
          nonce,
          metadataHash,
          [employeeA.account.address],
          [dummyHandle, dummyHandle],
          [dummyProof],
        ]),
      "ArrayLengthMismatch",
      [1n, 2n],
    );

    await expectCustomError(
      () =>
        contract.write.recordPayrollCommitment([
          payrollId,
          1n,
          nonce,
          metadataHash,
          [employeeA.account.address],
          [zeroHash],
          [dummyProof],
        ]),
      "InvalidEncryptedAmount",
      [0n],
    );

    assert.equal(await contract.read.isIntentNonceUsed([employer.account.address, nonce]), false);
  });

  void it("rejects invalid input proofs atomically and allows a clean retry", async function () {
    const contract = await deployContract();
    const payrollId = bytes32("payroll-proof-validation");
    const nonce = bytes32("nonce-proof-validation");
    const metadataHash = bytes32("metadata-proof-validation");
    const amount = 44_000_000_000n;
    const valid = await encryptAmounts(contract.address, employer.account.address, [amount]);
    const wrongContract = await encryptAmounts(outsider.account.address, employer.account.address, [amount]);
    const wrongUser = await encryptAmounts(contract.address, employeeA.account.address, [amount]);
    const wrongHandle = `0x${"0".repeat(63)}7` as Hex;

    await expectFailure(
      () =>
        contract.write.recordPayrollCommitment([
          payrollId,
          1n,
          nonce,
          metadataHash,
          [employeeA.account.address],
          wrongContract.handles,
          wrongContract.inputProofs,
        ]),
      /Invalid|Signer|Signature|InputVerifier|revert/i,
    );

    await expectFailure(
      () =>
        contract.write.recordPayrollCommitment([
          payrollId,
          1n,
          nonce,
          metadataHash,
          [employeeA.account.address],
          wrongUser.handles,
          wrongUser.inputProofs,
        ]),
      /Invalid|Signer|Signature|InputVerifier|revert/i,
    );

    await expectFailure(
      () =>
        contract.write.recordPayrollCommitment([
          payrollId,
          1n,
          nonce,
          metadataHash,
          [employeeA.account.address],
          [wrongHandle],
          valid.inputProofs,
        ]),
      /InvalidInputHandle|Invalid|InputVerifier|revert/i,
    );

    assert.equal(await contract.read.getCommitmentId([employer.account.address, payrollId, 1n]), zeroHash);
    assert.equal(await contract.read.isIntentNonceUsed([employer.account.address, nonce]), false);
    assert.equal(
      await contract.read.isInputProofUsed([employer.account.address, valid.proofHashes[0]!]),
      false,
    );

    await contract.write.recordPayrollCommitment([
      payrollId,
      1n,
      nonce,
      metadataHash,
      [employeeA.account.address],
      valid.handles,
      valid.inputProofs,
    ]);
    const commitmentId = await contract.read.getCommitmentId([employer.account.address, payrollId, 1n]);
    assert.notEqual(commitmentId, zeroHash);
    const commitment = await contract.read.getCommitment([commitmentId]);
    assert.equal(await decryptFor(contract.address, commitment.totalAmount, employer.account.address), amount);
  });

  void it("exposes fixed-point constants and preserves values above uint64", async function () {
    const contract = await deployContract();
    assert.equal(await contract.read.USD_SCALE(), USD_SCALE);
    assert.equal(await contract.read.MAX_EMPLOYEES(), MAX_EMPLOYEES);
    assert.equal(await contract.read.MAX_EMPLOYEE_AMOUNT_SCALED(), MAX_EMPLOYEE_AMOUNT_SCALED);
    assert.equal(await contract.read.MAX_PAYROLL_TOTAL_SCALED(), MAX_PAYROLL_TOTAL_SCALED);

    assert.ok(MAX_EMPLOYEE_AMOUNT_SCALED > UINT64_MAX);
    assert.ok(MAX_PAYROLL_TOTAL_SCALED > UINT64_MAX);
    assert.ok(MAX_REALISTIC_TOTAL < UINT128_MAX);
    assert.ok(MAX_REALISTIC_TOTAL <= MAX_PAYROLL_TOTAL_SCALED);

    const payrollId = bytes32("payroll-numeric-large");
    const first = MAX_EMPLOYEE_AMOUNT_SCALED;
    const second = MAX_EMPLOYEE_AMOUNT_SCALED - 1n;
    const expectedTotal = first + second;
    assert.ok(expectedTotal > UINT64_MAX);

    const encrypted = await encryptAmounts(contract.address, employer.account.address, [first, second]);
    await contract.write.recordPayrollCommitment([
      payrollId,
      1n,
      bytes32("nonce-numeric-large"),
      bytes32("metadata-numeric-large"),
      [employeeA.account.address, employeeB.account.address],
      encrypted.handles,
      encrypted.inputProofs,
    ]);

    const commitmentId = await contract.read.getCommitmentId([employer.account.address, payrollId, 1n]);
    const commitment = await contract.read.getCommitment([commitmentId]);
    assert.equal(
      await decryptFor(contract.address, commitment.totalAmount, employer.account.address),
      expectedTotal,
    );
    assert.equal(
      await decryptFor(contract.address, encrypted.handles[0], employeeA.account.address),
      first,
    );
    assert.equal(
      await decryptFor(contract.address, encrypted.handles[1], employeeB.account.address),
      second,
    );
  });

  void it("computes totals for the 60/61 employee chunk boundary", async function () {
    const contract = await deployContract();
    const payrollId = bytes32("payroll-boundary-61");
    const amount = 1_000_000_000n; // $10.00 each
    const amounts = Array.from({ length: 61 }, (_, index) => (index === 60 ? amount * 2n : amount));
    const employees = Array.from({ length: 61 }, (_, index) => syntheticAddress(0x4000 + index));
    const expectedTotal = 60n * amount + amount * 2n;

    const encrypted = await encryptAmounts(contract.address, employer.account.address, amounts);
    await contract.write.recordPayrollCommitment([
      payrollId,
      1n,
      bytes32("nonce-boundary-61"),
      bytes32("metadata-boundary-61"),
      employees,
      encrypted.handles,
      encrypted.inputProofs,
    ]);

    const commitmentId = await contract.read.getCommitmentId([employer.account.address, payrollId, 1n]);
    const commitment = await contract.read.getCommitment([commitmentId]);
    assert.equal(commitment.employeeCount, 61);
    assert.notEqual(commitment.totalAmount, encrypted.handles[60]);
    assert.equal(
      await decryptFor(contract.address, commitment.totalAmount, employer.account.address),
      expectedTotal,
    );
  });

  void it("supports 100 employees at the maximum per-employee bound without overflow", async function () {
    const contract = await deployContract();
    const payrollId = bytes32("payroll-max-100");
    const amounts = Array.from({ length: 100 }, () => MAX_EMPLOYEE_AMOUNT_SCALED);
    const employees = Array.from({ length: 100 }, (_, index) => {
      if (index === 0) return employeeA.account.address;
      if (index === 99) return employeeB.account.address;
      return syntheticAddress(0x6000 + index);
    });
    const expectedTotal = 100n * MAX_EMPLOYEE_AMOUNT_SCALED;
    assert.equal(expectedTotal, MAX_PAYROLL_TOTAL_SCALED - 99n);

    const encrypted = await encryptAmounts(contract.address, employer.account.address, amounts);
    const txHash = await contract.write.recordPayrollCommitment([
      payrollId,
      1n,
      bytes32("nonce-max-100"),
      bytes32("metadata-max-100"),
      employees,
      encrypted.handles,
      encrypted.inputProofs,
    ]);
    const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });

    const commitmentId = await contract.read.getCommitmentId([employer.account.address, payrollId, 1n]);
    const commitment = await contract.read.getCommitment([commitmentId]);
    assert.equal(commitment.employeeCount, 100);
    assert.equal(
      await decryptFor(contract.address, commitment.totalAmount, employer.account.address),
      expectedTotal,
    );
    const firstHandle = await contract.read.getEmployeeAmount([commitmentId, employeeA.account.address]);
    const lastHandle = await contract.read.getEmployeeAmount([commitmentId, employeeB.account.address]);
    assert.equal(firstHandle, encrypted.handles[0]);
    assert.equal(lastHandle, encrypted.handles[99]);
    assert.equal(
      await decryptFor(contract.address, firstHandle, employeeA.account.address),
      MAX_EMPLOYEE_AMOUNT_SCALED,
    );
    assert.equal(
      await decryptFor(contract.address, lastHandle, employeeB.account.address),
      MAX_EMPLOYEE_AMOUNT_SCALED,
    );
    await expectDecryptDenied(contract.address, commitment.totalAmount, employeeA.account.address);
    await expectDecryptDenied(contract.address, lastHandle, employeeA.account.address);

    const hcu = await fhevm.computeTransactionHCU(txHash);
    assert.ok(hcu.globalHCU > 0);
    assert.ok(hcu.maxHCUDepth > 0);
    assert.ok(hcu.globalHCU <= 20_000_000);
    assert.ok(hcu.maxHCUDepth <= 5_000_000);
    console.log(
      `[ConfidentialPayroll] 100-employee commitment gasUsed=${receipt.gasUsed} globalHCU=${hcu.globalHCU} maxHCUDepth=${hcu.maxHCUDepth}`,
    );
  });

  void it("preserves historical ACL access and append-only history across versions", async function () {
    const contract = await deployContract();
    const payrollId = bytes32("payroll-history");
    const metadataHash = bytes32("metadata-history");
    const amountA1 = 51_000_000_000n;
    const amountB1 = 52_000_000_000n;
    const amountA2 = 61_000_000_000n;

    const firstEncrypted = await encryptAmounts(
      contract.address,
      employer.account.address,
      [amountA1, amountB1],
    );
    await contract.write.recordPayrollCommitment([
      payrollId,
      1n,
      bytes32("nonce-history-1"),
      metadataHash,
      [employeeA.account.address, employeeB.account.address],
      firstEncrypted.handles,
      firstEncrypted.inputProofs,
    ]);
    const firstId = await contract.read.getCommitmentId([employer.account.address, payrollId, 1n]);
    const firstCommitment = await contract.read.getCommitment([firstId]);
    const oldAHandle = await contract.read.getEmployeeAmount([firstId, employeeA.account.address]);
    const oldBHandle = await contract.read.getEmployeeAmount([firstId, employeeB.account.address]);

    const secondEncrypted = await encryptAmounts(contract.address, employer.account.address, [amountA2]);
    await contract.write.recordPayrollCommitment([
      payrollId,
      2n,
      bytes32("nonce-history-2"),
      metadataHash,
      [employeeA.account.address],
      secondEncrypted.handles,
      secondEncrypted.inputProofs,
    ]);
    const secondId = await contract.read.getCommitmentId([employer.account.address, payrollId, 2n]);
    const secondCommitment = await contract.read.getCommitment([secondId]);
    const newAHandle = await contract.read.getEmployeeAmount([secondId, employeeA.account.address]);

    assert.notEqual(firstId, secondId);
    assert.equal(await contract.read.getCommitmentId([employer.account.address, payrollId, 1n]), firstId);
    assert.deepEqual(await contract.read.getCommitment([firstId]), firstCommitment);
    assert.equal(await contract.read.isPayrollVersionCommitted([employer.account.address, payrollId, 1n]), true);
    assert.equal(await contract.read.isPayrollVersionCommitted([employer.account.address, payrollId, 2n]), true);

    // Historical ACL grants are append-only and remain usable after later versions.
    assert.equal(await decryptFor(contract.address, oldAHandle, employeeA.account.address), amountA1);
    assert.equal(await decryptFor(contract.address, oldBHandle, employeeB.account.address), amountB1);
    assert.equal(await decryptFor(contract.address, newAHandle, employeeA.account.address), amountA2);
    assert.equal(await isAllowed(contract.address, oldBHandle, employeeB.account.address), true);

    // Removed employee keeps old access only; no new-version access leaks.
    await expectCustomError(
      () => contract.read.getEmployeeAmount([secondId, employeeB.account.address]),
      "EmployeeNotInCommitment",
      [secondId, employeeB.account.address],
    );
    await expectDecryptDenied(contract.address, newAHandle, employeeB.account.address);
    await expectDecryptDenied(contract.address, secondCommitment.totalAmount, employeeB.account.address);

    // Employer can decrypt each total but never employee amount handles.
    assert.equal(
      await decryptFor(contract.address, firstCommitment.totalAmount, employer.account.address),
      amountA1 + amountB1,
    );
    assert.equal(
      await decryptFor(contract.address, secondCommitment.totalAmount, employer.account.address),
      amountA2,
    );
    await expectDecryptDenied(contract.address, oldAHandle, employer.account.address);
    await expectDecryptDenied(contract.address, oldBHandle, employer.account.address);
    await expectDecryptDenied(contract.address, newAHandle, employer.account.address);

    await expectCustomError(
      () => contract.read.getCommitment([zeroHash]),
      "CommitmentNotFound",
    );
    await expectCustomError(
      () => contract.read.getEmployeeAmount([firstId, outsider.account.address]),
      "EmployeeNotInCommitment",
      [firstId, outsider.account.address],
    );
  });

  void it("emits metadata-only events and exposes no payable or settlement functions", async function () {
    const contract = await deployContract();
    const payrollId = bytes32("payroll-event-privacy");
    const intentNonce = bytes32("nonce-event-privacy");
    const metadataHash = bytes32("metadata-event-privacy");
    const amount = 123_456_789_000n;
    const encrypted = await encryptAmounts(contract.address, employer.account.address, [amount]);
    const txHash = await contract.write.recordPayrollCommitment([
      payrollId,
      1n,
      intentNonce,
      metadataHash,
      [employeeA.account.address],
      encrypted.handles,
      encrypted.inputProofs,
    ]);
    const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });

    const parsedLogs = parseEventLogs({
      abi: contract.abi,
      eventName: "PayrollCommitted",
      logs: receipt.logs,
    });
    assert.equal(parsedLogs.length, 1);
    const log = parsedLogs[0]!;
    // 4 topics (signature + 3 indexed metadata fields) and 5 ABI words of metadata only.
    assert.equal(log.topics.length, 4);
    assert.equal(log.data.length, 2 + 5 * 64);
    const serializedEvent = JSON.stringify(log.args, (_, value) =>
      typeof value === "bigint" ? value.toString() : value,
    );
    assert.equal(serializedEvent.includes(amount.toString()), false);
    assert.equal(serializedEvent.includes(encrypted.handles[0]!), false);

    const abi = contract.abi as readonly {
      type: string;
      name?: string;
      stateMutability?: string;
    }[];
    const writeFunctions = abi.filter((item) => item.type === "function" && item.stateMutability !== "view" && item.stateMutability !== "pure");
    assert.deepEqual(
      writeFunctions.map((item) => item.name),
      ["recordPayrollCommitment"],
    );
    assert.equal(abi.some((item) => item.stateMutability === "payable"), false);
    assert.equal(
      abi.some((item) => item.type === "function" && /transfer|approve|withdraw|settle|refund|release|claim|paid|^pay$/i.test(item.name ?? "")),
      false,
    );
  });
});
