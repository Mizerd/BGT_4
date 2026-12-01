// SPDX-License-Identifier: GPL-3.0-only
pragma solidity 0.8.28;

contract TrustEscrow {
    enum State { Funded, InProgress, Submitted, Completed, Cancelled, Disputed, Resolved }

    struct Job {
        address client;
        address freelancer;
        address arbitrator;
        uint256 amount;
        uint256 deliveryDeadline;
        uint256 reviewPeriod;
        uint256 reviewDeadline;
        uint256 disputeDeadline;
        string title;
        bytes32 workHash;
        State state;
    }

    error JobNotFound();
    error InvalidParticipants();
    error InvalidTitle();
    error InvalidAmount();
    error InvalidDeadline();
    error InvalidReviewPeriod();
    error Unauthorized();
    error InvalidState();
    error DeadlinePassed();
    error DeadlineNotReached();
    error InvalidWorkHash();
    error InvalidAllocation();
    error NothingToWithdraw();
    error TransferFailed();
    error ReentrantCall();

    uint256 public constant MAX_TITLE_BYTES = 120;
    uint256 public constant MAX_DELIVERY_DELAY = 365 days;
    uint256 public constant MAX_REVIEW_PERIOD = 30 days;
    uint256 public constant ARBITRATION_PERIOD = 7 days;

    mapping(uint256 => Job) private jobs;
    mapping(address => uint256) public balances;
    uint256 public jobCount;
    uint256 public totalLocked;
    uint256 public totalWithdrawable;
    bool private withdrawing;

    function getJob(uint256 jobId) external view returns (Job memory) {
        return _getJob(jobId);
    }

    function _getJob(uint256 jobId) private view returns (Job storage job) {
        if (jobId >= jobCount) revert JobNotFound();
        return jobs[jobId];
    }

    function _requireState(Job storage job, State expected) private view {
        if (job.state != expected) revert InvalidState();
    }
}
