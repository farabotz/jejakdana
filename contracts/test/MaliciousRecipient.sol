// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IJejakDana {
    function disburse(
        uint256 campaignId,
        address recipient,
        uint256 amount,
        string calldata purpose,
        string calldata proofURI,
        bytes32 proofHash
    ) external returns (uint256);
}

/// @notice Kontrak uji: penerima jahat yang mencoba memanggil ulang disburse() saat menerima ETH.
/// @dev Hanya untuk test. Kontrak ini dijadikan pengelola kampanye sekaligus penerima terverifikasi,
///      sehingga satu-satunya yang menghalangi serangan adalah nonReentrant.
contract MaliciousRecipient {
    enum Mode {
        Accept, // terima ETH biasa
        ReenterAndSwallow, // coba reentrancy, tangkap kegagalannya, transfer luar tetap sukses
        ReenterAndBubble, // coba reentrancy, biarkan kegagalan naik -> transfer luar gagal
        Reject // tolak semua ETH
    }

    IJejakDana public immutable target;
    Mode public mode;
    uint256 public campaignId;
    uint256 public attackAmount;
    uint256 public reentryAttempts;
    bool public reentryBlocked;
    bytes public lastRevertData;

    constructor(address target_) {
        target = IJejakDana(target_);
    }

    function setMode(Mode mode_, uint256 campaignId_, uint256 attackAmount_) external {
        mode = mode_;
        campaignId = campaignId_;
        attackAmount = attackAmount_;
    }

    /// @notice Memulai penyaluran (kontrak ini adalah pengelola kampanye) ke dirinya sendiri.
    function startDisburse(uint256 campaignId_, uint256 amount) external {
        target.disburse(campaignId_, address(this), amount, "serangan", "ipfs://serangan", keccak256("serangan"));
    }

    receive() external payable {
        if (mode == Mode.Reject) revert("ditolak");
        if (mode == Mode.Accept) return;

        reentryAttempts += 1;
        if (mode == Mode.ReenterAndSwallow) {
            try target.disburse(campaignId, address(this), attackAmount, "ulang", "ipfs://ulang", keccak256("ulang")) {
                reentryBlocked = false;
            } catch (bytes memory reason) {
                reentryBlocked = true;
                lastRevertData = reason;
            }
        } else {
            target.disburse(campaignId, address(this), attackAmount, "ulang", "ipfs://ulang", keccak256("ulang"));
        }
    }
}
