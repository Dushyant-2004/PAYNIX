import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";

export default buildModule("ConfidentialPayrollModule", (m) => {
  const confidentialPayroll = m.contract("ConfidentialPayroll");
  return { confidentialPayroll };
});
