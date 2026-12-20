// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import { FHE, euint128, externalEuint128 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaMultiChainConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

/// @title ConfidentialPayroll
/// @notice Append-only encrypted payroll commitments for PAYNIX on FHEVM chains
///         (including BNB Smart Chain Testnet, chain ID 97).
///
/// @dev Scope and non-goals
///      - This contract is a commitment/attestation registry only. It holds no funds, has no
///        payable functions, performs no token transfers, and has no paid/settled status.
///      - Each `recordPayrollCommitment` call stores one encrypted employee amount per unique
///        employee wallet and one homomorphically computed encrypted payroll total.
///      - Plaintext salaries, the plaintext total, and plaintext input values are never emitted
///        in events and are never stored in plaintext on-chain.
///
/// @dev Fixed-point numeric domain
///      - Amounts are USD fixed-point values scaled by `10^8` (8 decimal places). The caller must
///        convert decimal USD strings to integer base units off-chain without JavaScript floating
///        point arithmetic.
///      - Supported FHE type is `euint128` for both employee amounts and the total. `euint64` is
///        NOT sufficient: the payroll domain allows values above `type(uint64).max`.
///      - Expected off-chain input domain (matching PAYNIX validation):
///          * employee amount: `1 .. 99_999_999_999_999_999_999` (`10^20 - 1`, i.e. 12 whole
///            digits plus 8 decimals), `MAX_EMPLOYEE_AMOUNT_SCALED`;
///          * employee count: `1 .. 100`, `MAX_EMPLOYEES`;
///          * payroll total: at most `9_999_999_999_999_999_999_999` (`10^22 - 1`),
///            `MAX_PAYROLL_TOTAL_SCALED`.
///      - With those off-chain bounds, `100 * (10^20 - 1) = 10^22 - 100 < 2^128`, so the
///        homomorphic additions cannot wrap or truncate. FHEVM addition is modular in the
///        encrypted type; the contract cannot synchronously inspect or reject an encrypted
///        plaintext outside this documented domain. Callers/SDK/backend MUST enforce the bounds
///        before encrypting. See README.md for this residual risk.
///
/// @dev ACL / confidentiality model
///      - Employer (`msg.sender`): persistent `FHE.allow` on the payroll total ciphertext only.
///      - Each employee wallet: persistent `FHE.allow` on that employee's own amount ciphertext
///        only. Employees are not allowed the total or any other employee's amount.
///      - The contract persistently allows itself (`FHE.allowThis`) on stored ciphertexts so FHE
///        operations remain possible; the contract exposes no decryption function.
///      - For a one-employee payroll, the total and the employee's salary are mathematically
///        equal even though they use distinct ciphertext handles. The total therefore inherently
///        discloses the single employee's salary to the employer; this is a property of the
///        payroll data, not an ACL grant on the salary handle.
///      - FHEVM ACL permissions are append-only and not practically revocable. Once an employee
///        is allowed to decrypt a historical amount ciphertext, that permission persists for the
///        lifetime of the ciphertext/ACL. The SDK/app should not overstate historical privacy.
///
/// @dev Public metadata leakage
///      - Publicly visible metadata includes employer address, payroll ID, version, employee
///        count, commit timestamp, recipient metadata hash, intent nonce, commitment IDs, and
///        ciphertext handles. Transaction calldata also necessarily contains employee wallet
///        addresses passed for ACL grants. Observers can link commitments, versions, employers,
///        recipients, and timestamps; only the encrypted amounts and total are confidential
///        (subject to the limitations above).
///
/// @dev Off-chain storage note
///      - MongoDB/payroll records in the broader PAYNIX app may hold plaintext employee salaries
///        and totals. On-chain confidentiality does not protect plaintext data stored in MongoDB
///        or in application logs; securing that data is a separate backend requirement.
///
/// @dev Replay protection
///      - `intentNonce` is single-use per employer and consumed atomically in the same
///        transaction that creates the commitment.
///      - `(employer, payrollId, payrollVersion)` is single-use; duplicate submissions revert.
///      - Each `inputProof` in `inputProofs` is consumed once per employer (identified by its
///        hash), so an old proof cannot be repurposed under a fresh nonce or version to duplicate
///        ciphertexts.
///      - FHEVM input proofs bind ciphertext bundles to employer wallet, contract address, chain
///        ID, and FHE type, but not to payroll ID/version/intent nonce. This contract enforces run
///        uniqueness and replay rejection itself.
///
/// @dev Batched input proofs
///      - One FHEVM input proof can pack at most 2048 bits of encrypted input values, i.e. at
///        most 16 `euint128` handles. Callers must encrypt in ordered chunks of up to
///        `MAX_INPUTS_PER_PROOF` (exactly 16 handles per chunk except the final chunk) and pass
///        the corresponding `inputProofs` array. The contract verifies handle `i` against proof
///        `i / MAX_INPUTS_PER_PROOF`.
contract ConfidentialPayroll is ZamaMultiChainConfig {
    /// @notice Maximum number of employees in one payroll commitment.
    uint256 public constant MAX_EMPLOYEES = 100;

    /// @notice Maximum number of encrypted euint128 handles summed in one `FHE.sum` call.
    /// @dev FHEVM limits `fheSum` for wide (Uint64/Uint128) types to 60 handles per call.
    uint256 private constant MAX_SUM_CHUNK = 60;

    /// @notice Maximum number of euint128 inputs packed into one FHEVM input proof.
    /// @dev The input proof payload carries at most 2048 bits of typed values; 16 * 128 = 2048.
    uint256 public constant MAX_INPUTS_PER_PROOF = 16;

    /// @notice USD fixed-point scale (8 decimal places).
    uint256 public constant USD_SCALE = 100_000_000;

    /// @notice Maximum supported single-employee amount, scaled by `USD_SCALE`.
    /// @dev 12 whole USD digits + 8 decimal places: `10^20 - 1`.
    uint128 public constant MAX_EMPLOYEE_AMOUNT_SCALED = 99_999_999_999_999_999_999;

    /// @notice Maximum supported payroll total, scaled by `USD_SCALE` (`10^22 - 1`).
    uint128 public constant MAX_PAYROLL_TOTAL_SCALED = 9_999_999_999_999_999_999_999;

    /// @notice Encrypted payroll commitment metadata and total handle.
    /// @dev `totalAmount` is an `euint128` ciphertext handle (ABI-encoded as `bytes32`).
    struct PayrollCommitment {
        address employer;
        uint64 payrollVersion;
        uint64 committedAt;
        uint32 employeeCount;
        bytes32 payrollId;
        bytes32 recipientMetadataHash;
        bytes32 intentNonce;
        euint128 totalAmount;
    }

    /// @notice Commitments keyed by deterministic commitment ID.
    mapping(bytes32 commitmentId => PayrollCommitment) private _commitments;

    /// @notice Encrypted employee amounts keyed by commitment ID and employee address.
    mapping(bytes32 commitmentId => mapping(address employee => euint128 amount)) private _employeeAmounts;

    /// @notice Whether an employer has already consumed an intent nonce.
    mapping(address employer => mapping(bytes32 intentNonce => bool used)) private _usedIntentNonces;

    /// @notice Commitment ID for each employer + payroll ID + version tuple (zero if unused).
    mapping(address employer => mapping(bytes32 payrollId => mapping(uint64 version => bytes32 commitmentId)))
        private _payrollVersionCommitments;

    /// @notice Whether an employer has already consumed an input proof hash.
    mapping(address employer => mapping(bytes32 inputProofHash => bool used)) private _usedInputProofs;

    event PayrollCommitted(
        bytes32 indexed commitmentId,
        address indexed employer,
        bytes32 indexed payrollId,
        uint64 payrollVersion,
        uint32 employeeCount,
        uint64 committedAt,
        bytes32 recipientMetadataHash,
        bytes32 intentNonce
    );

    error PayrollIdRequired();
    error PayrollVersionRequired();
    error IntentNonceRequired();
    error RecipientMetadataHashRequired();
    error EmptyEmployeeList();
    error TooManyEmployees(uint256 employeeCount, uint256 maxEmployees);
    error ArrayLengthMismatch(uint256 employeeCount, uint256 encryptedAmountCount);
    error EmptyInputProof();
    error InvalidInputProofCount(uint256 inputProofCount, uint256 expectedProofCount);
    error DuplicateInputProof(bytes32 inputProofHash);
    error ZeroEmployeeAddress(uint256 index);
    error DuplicateEmployeeAddress(address employee);
    error InvalidEncryptedAmount(uint256 index);
    error IntentNonceAlreadyUsed(address employer, bytes32 intentNonce);
    error InputProofAlreadyUsed(address employer, bytes32 inputProofHash);
    error PayrollVersionAlreadyCommitted(
        address employer, bytes32 payrollId, uint64 payrollVersion, bytes32 existingCommitmentId
    );
    error CommitmentNotFound(bytes32 commitmentId);
    error EmployeeNotInCommitment(bytes32 commitmentId, address employee);

    /// @notice Appends one encrypted payroll commitment and consumes its intent nonce atomically.
    /// @param payrollId Off-chain payroll identifier (must be non-zero).
    /// @param payrollVersion Payroll run version (must be non-zero).
    /// @param intentNonce Single-use per-employer intent nonce (must be non-zero).
    /// @param recipientMetadataHash Hash of recipient/payroll metadata (must be non-zero).
    /// @param employees Unique non-zero employee wallet addresses (1..MAX_EMPLOYEES).
    /// @param encryptedAmounts One `externalEuint128` salary per employee, in matching order.
    /// @param inputProofs Ordered FHEVM input proofs covering `encryptedAmounts` in chunks of
    ///        `MAX_INPUTS_PER_PROOF` (16) handles per proof, bound to `msg.sender` and this
    ///        contract address.
    /// @return commitmentId Deterministic ID for `(chain, contract, employer, payrollId, version)`.
    function recordPayrollCommitment(
        bytes32 payrollId,
        uint64 payrollVersion,
        bytes32 intentNonce,
        bytes32 recipientMetadataHash,
        address[] calldata employees,
        externalEuint128[] calldata encryptedAmounts,
        bytes[] calldata inputProofs
    ) external returns (bytes32 commitmentId) {
        _validateCommitmentInputs(
            payrollId, payrollVersion, intentNonce, recipientMetadataHash, employees, encryptedAmounts, inputProofs
        );

        if (_usedIntentNonces[msg.sender][intentNonce]) {
            revert IntentNonceAlreadyUsed(msg.sender, intentNonce);
        }

        bytes32[] memory inputProofHashes = _validateAndHashFreshProofs(inputProofs);

        commitmentId = _deriveCommitmentId(msg.sender, payrollId, payrollVersion);
        bytes32 existingCommitmentId = _payrollVersionCommitments[msg.sender][payrollId][payrollVersion];
        if (existingCommitmentId != bytes32(0)) {
            revert PayrollVersionAlreadyCommitted(msg.sender, payrollId, payrollVersion, existingCommitmentId);
        }

        // Effects: consume nonce/proofs and reserve the payroll ID/version key before FHE calls.
        // Any later failure reverts all state changes atomically.
        _usedIntentNonces[msg.sender][intentNonce] = true;
        for (uint256 p = 0; p < inputProofHashes.length; ++p) {
            _usedInputProofs[msg.sender][inputProofHashes[p]] = true;
        }
        _payrollVersionCommitments[msg.sender][payrollId][payrollVersion] = commitmentId;

        euint128 total = _storeEmployeeAmountsAndComputeTotal(
            commitmentId, employees, encryptedAmounts, inputProofs
        );
        FHE.allowThis(total);
        FHE.allow(total, msg.sender);

        PayrollCommitment storage commitment = _commitments[commitmentId];
        commitment.employer = msg.sender;
        commitment.payrollVersion = payrollVersion;
        commitment.committedAt = uint64(block.timestamp);
        commitment.employeeCount = uint32(employees.length);
        commitment.payrollId = payrollId;
        commitment.recipientMetadataHash = recipientMetadataHash;
        commitment.intentNonce = intentNonce;
        commitment.totalAmount = total;

        _emitPayrollCommitted(commitmentId);
    }

    /// @dev Emits the public commitment metadata from storage without exposing encrypted values.
    function _emitPayrollCommitted(bytes32 commitmentId) private {
        PayrollCommitment storage commitment = _commitments[commitmentId];
        emit PayrollCommitted(
            commitmentId,
            commitment.employer,
            commitment.payrollId,
            commitment.payrollVersion,
            commitment.employeeCount,
            commitment.committedAt,
            commitment.recipientMetadataHash,
            commitment.intentNonce
        );
    }

    /// @dev Validates all non-encrypted inputs and batched external handles before any state change.
    function _validateCommitmentInputs(
        bytes32 payrollId,
        uint64 payrollVersion,
        bytes32 intentNonce,
        bytes32 recipientMetadataHash,
        address[] calldata employees,
        externalEuint128[] calldata encryptedAmounts,
        bytes[] calldata inputProofs
    ) private pure {
        if (payrollId == bytes32(0)) revert PayrollIdRequired();
        if (payrollVersion == 0) revert PayrollVersionRequired();
        if (intentNonce == bytes32(0)) revert IntentNonceRequired();
        if (recipientMetadataHash == bytes32(0)) revert RecipientMetadataHashRequired();

        uint256 employeeCount = employees.length;
        if (employeeCount == 0) revert EmptyEmployeeList();
        if (employeeCount > MAX_EMPLOYEES) revert TooManyEmployees(employeeCount, MAX_EMPLOYEES);
        if (encryptedAmounts.length != employeeCount) {
            revert ArrayLengthMismatch(employeeCount, encryptedAmounts.length);
        }
        uint256 expectedProofCount = (employeeCount + MAX_INPUTS_PER_PROOF - 1) / MAX_INPUTS_PER_PROOF;
        if (inputProofs.length != expectedProofCount) {
            revert InvalidInputProofCount(inputProofs.length, expectedProofCount);
        }
        // Require proof verification for fresh encrypted inputs rather than empty-proof reuse.
        for (uint256 p = 0; p < expectedProofCount; ++p) {
            if (inputProofs[p].length == 0) revert EmptyInputProof();
        }

        for (uint256 i = 0; i < employeeCount; ++i) {
            address employee = employees[i];
            if (employee == address(0)) revert ZeroEmployeeAddress(i);
            if (externalEuint128.unwrap(encryptedAmounts[i]) == bytes32(0)) {
                revert InvalidEncryptedAmount(i);
            }
            // Max 100 employees, so O(n^2) duplicate detection is bounded and simple.
            for (uint256 j = 0; j < i; ++j) {
                if (employees[j] == employee) revert DuplicateEmployeeAddress(employee);
            }
        }
    }

    /// @dev Checks each proof is fresh for the employer and unique within this call, returning hashes.
    function _validateAndHashFreshProofs(bytes[] calldata inputProofs)
        private
        view
        returns (bytes32[] memory proofHashes)
    {
        uint256 proofCount = inputProofs.length;
        proofHashes = new bytes32[](proofCount);
        for (uint256 p = 0; p < proofCount; ++p) {
            bytes32 proofHash = keccak256(inputProofs[p]);
            if (_usedInputProofs[msg.sender][proofHash]) {
                revert InputProofAlreadyUsed(msg.sender, proofHash);
            }
            for (uint256 q = 0; q < p; ++q) {
                if (proofHashes[q] == proofHash) revert DuplicateInputProof(proofHash);
            }
            proofHashes[p] = proofHash;
        }
    }

    /// @dev Verifies each encrypted input, grants employee ACL access, stores handles, and computes total.
    function _storeEmployeeAmountsAndComputeTotal(
        bytes32 commitmentId,
        address[] calldata employees,
        externalEuint128[] calldata encryptedAmounts,
        bytes[] calldata inputProofs
    ) private returns (euint128 total) {
        uint256 employeeCount = employees.length;
        euint128[] memory amounts = new euint128[](employeeCount);
        for (uint256 i = 0; i < employeeCount; ++i) {
            euint128 amount = FHE.fromExternal(encryptedAmounts[i], inputProofs[i / MAX_INPUTS_PER_PROOF]);
            amounts[i] = amount;
            FHE.allowThis(amount);
            FHE.allow(amount, employees[i]);
            _employeeAmounts[commitmentId][employees[i]] = amount;
        }

        total = _computeTotal(amounts);
    }

    /// @notice Returns commitment public metadata and the total ciphertext handle.
    function getCommitment(bytes32 commitmentId) external view returns (PayrollCommitment memory) {
        PayrollCommitment storage commitment = _commitments[commitmentId];
        if (commitment.employer == address(0)) revert CommitmentNotFound(commitmentId);
        return commitment;
    }

    /// @notice Returns the commitment ID for an employer + payroll ID + version, or zero if none.
    function getCommitmentId(address employer, bytes32 payrollId, uint64 payrollVersion)
        external
        view
        returns (bytes32)
    {
        return _payrollVersionCommitments[employer][payrollId][payrollVersion];
    }

    /// @notice Returns whether an employer has consumed an intent nonce.
    function isIntentNonceUsed(address employer, bytes32 intentNonce) external view returns (bool) {
        return _usedIntentNonces[employer][intentNonce];
    }

    /// @notice Returns whether an employer has consumed an input proof hash.
    function isInputProofUsed(address employer, bytes32 inputProofHash) external view returns (bool) {
        return _usedInputProofs[employer][inputProofHash];
    }

    /// @notice Returns whether an employer + payroll ID + version has been committed.
    function isPayrollVersionCommitted(address employer, bytes32 payrollId, uint64 payrollVersion)
        external
        view
        returns (bool)
    {
        return _payrollVersionCommitments[employer][payrollId][payrollVersion] != bytes32(0);
    }

    /// @notice Returns an employee's encrypted amount handle for a commitment.
    /// @dev Returning the handle does not reveal plaintext; decryption still requires ACL access.
    function getEmployeeAmount(bytes32 commitmentId, address employee) external view returns (euint128) {
        if (_commitments[commitmentId].employer == address(0)) revert CommitmentNotFound(commitmentId);
        euint128 amount = _employeeAmounts[commitmentId][employee];
        if (euint128.unwrap(amount) == bytes32(0)) revert EmployeeNotInCommitment(commitmentId, employee);
        return amount;
    }

    /// @dev Deterministic ID bound to chain, deployment, employer, payroll ID, and version.
    function _deriveCommitmentId(address employer, bytes32 payrollId, uint64 payrollVersion)
        private
        view
        returns (bytes32)
    {
        return keccak256(abi.encode(block.chainid, address(this), employer, payrollId, payrollVersion));
    }

    /// @dev Computes the homomorphic total without exceeding FHEVM `fheSum` chunk or HCU limits.
    ///      - Payrolls up to 60 employees: one `FHE.sum` (for 1 employee this also creates a
    ///        distinct total handle so employer ACL applies only to the total handle).
    ///      - Payrolls of 61..100 employees: two `FHE.sum` chunks (<= 60 each) added together.
    function _computeTotal(euint128[] memory amounts) private returns (euint128) {
        uint256 count = amounts.length;
        if (count <= MAX_SUM_CHUNK) {
            return FHE.sum(amounts);
        }

        euint128[] memory first = new euint128[](MAX_SUM_CHUNK);
        for (uint256 i = 0; i < MAX_SUM_CHUNK; ++i) {
            first[i] = amounts[i];
        }

        uint256 secondLength = count - MAX_SUM_CHUNK;
        euint128 secondSum;
        if (secondLength == 1) {
            secondSum = amounts[MAX_SUM_CHUNK];
        } else {
            euint128[] memory second = new euint128[](secondLength);
            for (uint256 i = 0; i < secondLength; ++i) {
                second[i] = amounts[MAX_SUM_CHUNK + i];
            }
            secondSum = FHE.sum(second);
        }

        return FHE.add(FHE.sum(first), secondSum);
    }
}
