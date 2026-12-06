// SPDX-License-Identifier: GPL-3.0-only
pragma solidity 0.8.28;

import "../TrustEscrow.sol";

contract EscrowReceiver {
    error ReceiverRejected();

    TrustEscrow public immutable escrow;
    bool public rejectEther;
    bool public bubbleFailure;
    bool public callbackAttempted;
    bool public callbackSucceeded;
    bytes public callbackData;
    bytes public callbackResult;
    uint256 public received;
    uint256 public observedCredit;
    uint256 public observedWithdrawable;
    uint256 public observedLocked;

    constructor(address escrowAddress) {
        escrow = TrustEscrow(escrowAddress);
    }

    function configure(bool reject, bytes calldata callback, bool bubble) external {
        rejectEther = reject;
        callbackData = callback;
        bubbleFailure = bubble;
        callbackAttempted = false;
        callbackSucceeded = false;
        delete callbackResult;
    }

    function createJob(address freelancer, address arbitrator, uint256 deadline) external payable {
        escrow.createJob{value: msg.value}(freelancer, arbitrator, "Receiver job", deadline, 300);
    }

    function acceptJob(uint256 jobId) external {
        escrow.acceptJob(jobId);
    }

    function submitWork(uint256 jobId, bytes32 workHash) external {
        escrow.submitWork(jobId, workHash);
    }

    function cancelJob(uint256 jobId) external {
        escrow.cancelJob(jobId);
    }

    function withdraw() external {
        escrow.withdraw();
    }

    receive() external payable {
        if (rejectEther) revert ReceiverRejected();
        received += msg.value;
        observedCredit = escrow.balances(address(this));
        observedWithdrawable = escrow.totalWithdrawable();
        observedLocked = escrow.totalLocked();

        if (callbackData.length > 0 && !callbackAttempted) {
            callbackAttempted = true;
            (callbackSucceeded, callbackResult) = address(escrow).call(callbackData);
            if (bubbleFailure && !callbackSucceeded) revert ReceiverRejected();
        }
    }
}
