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

    constructor(address sutartiesAdresas) {
        escrow = TrustEscrow(sutartiesAdresas);
    }

    function configure(bool atmestiEther, bytes calldata atgalinisKvietimas, bool perduotiKlaida) external {
        rejectEther = atmestiEther;
        callbackData = atgalinisKvietimas;
        bubbleFailure = perduotiKlaida;
        callbackAttempted = false;
        callbackSucceeded = false;
        delete callbackResult;
    }

    function createJob(address vykdytojas, address arbitras, uint256 pateikimoTerminas) external payable {
        escrow.createJob{value: msg.value}(vykdytojas, arbitras, "Receiver job", pateikimoTerminas, 300);
    }

    function acceptJob(uint256 darboId) external {
        escrow.acceptJob(darboId);
    }

    function submitWork(uint256 darboId, bytes32 rezultatoMaisas) external {
        escrow.submitWork(darboId, rezultatoMaisas);
    }

    function cancelJob(uint256 darboId) external {
        escrow.cancelJob(darboId);
    }

    function withdraw() external {
        escrow.withdraw();
    }

    // Gavėjas gali atmesti ETH arba išmokos metu vieną kartą kviesti sutartį iš naujo.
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
