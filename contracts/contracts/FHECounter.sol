// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import { FHE, euint32, externalEuint32 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaMultiChainConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

/// @title A minimal FHE counter used to verify the PAYNIX FHEVM toolchain
/// @notice This is the official FHEVM Hardhat template example contract, not payroll logic.
contract FHECounter is ZamaMultiChainConfig {
    euint32 private _count;

    function getCount() external view returns (euint32) {
        return _count;
    }

    /// @notice Increments the counter by an encrypted input.
    /// @dev Overflow/underflow checks are intentionally omitted in this example.
    function increment(externalEuint32 inputEuint32, bytes calldata inputProof) external {
        euint32 encryptedEuint32 = FHE.fromExternal(inputEuint32, inputProof);

        _count = FHE.add(_count, encryptedEuint32);

        FHE.allowThis(_count);
        FHE.allow(_count, msg.sender);
    }

    /// @notice Decrements the counter by an encrypted input.
    /// @dev Overflow/underflow checks are intentionally omitted in this example.
    function decrement(externalEuint32 inputEuint32, bytes calldata inputProof) external {
        euint32 encryptedEuint32 = FHE.fromExternal(inputEuint32, inputProof);

        _count = FHE.sub(_count, encryptedEuint32);

        FHE.allowThis(_count);
        FHE.allow(_count, msg.sender);
    }
}
