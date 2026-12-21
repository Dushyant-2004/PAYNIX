export const FHEVM_CHAIN_ID = 97;
export const FHEVM_MAX_EMPLOYEES = 100;
export const FHEVM_INPUTS_PER_PROOF = 16;
export const FHEVM_MAX_EMPLOYEE_AMOUNT_SCALED = 99_999_999_999_999_999_999n;

export const confidentialPayrollAbi = [
  {
    type: "function",
    name: "recordPayrollCommitment",
    stateMutability: "nonpayable",
    inputs: [
      { name: "payrollId", type: "bytes32" },
      { name: "payrollVersion", type: "uint64" },
      { name: "intentNonce", type: "bytes32" },
      { name: "recipientMetadataHash", type: "bytes32" },
      { name: "employees", type: "address[]" },
      { name: "encryptedAmounts", type: "bytes32[]" },
      { name: "inputProofs", type: "bytes[]" },
    ],
    outputs: [{ name: "commitmentId", type: "bytes32" }],
  },
  {
    type: "function",
    name: "getCommitment",
    stateMutability: "view",
    inputs: [{ name: "commitmentId", type: "bytes32" }],
    outputs: [
      {
        name: "",
        type: "tuple",
        components: [
          { name: "employer", type: "address" },
          { name: "payrollVersion", type: "uint64" },
          { name: "committedAt", type: "uint64" },
          { name: "employeeCount", type: "uint32" },
          { name: "payrollId", type: "bytes32" },
          { name: "recipientMetadataHash", type: "bytes32" },
          { name: "intentNonce", type: "bytes32" },
          { name: "totalAmount", type: "bytes32" },
        ],
      },
    ],
  },
  {
    type: "function",
    name: "getCommitmentId",
    stateMutability: "view",
    inputs: [
      { name: "employer", type: "address" },
      { name: "payrollId", type: "bytes32" },
      { name: "payrollVersion", type: "uint64" },
    ],
    outputs: [{ name: "", type: "bytes32" }],
  },
  {
    type: "function",
    name: "getEmployeeAmount",
    stateMutability: "view",
    inputs: [
      { name: "commitmentId", type: "bytes32" },
      { name: "employee", type: "address" },
    ],
    outputs: [{ name: "", type: "bytes32" }],
  },
  {
    type: "event",
    name: "PayrollCommitted",
    anonymous: false,
    inputs: [
      { indexed: true, name: "commitmentId", type: "bytes32" },
      { indexed: true, name: "employer", type: "address" },
      { indexed: true, name: "payrollId", type: "bytes32" },
      { indexed: false, name: "payrollVersion", type: "uint64" },
      { indexed: false, name: "employeeCount", type: "uint32" },
      { indexed: false, name: "committedAt", type: "uint64" },
      { indexed: false, name: "recipientMetadataHash", type: "bytes32" },
      { indexed: false, name: "intentNonce", type: "bytes32" },
    ],
  },
] as const;
