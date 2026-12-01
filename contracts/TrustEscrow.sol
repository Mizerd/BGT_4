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

    // Packed into four fixed slots plus the title; getJob still returns Job.
    struct StoredJob {
        address client;
        uint64 deliveryDeadline;
        uint32 reviewPeriod;
        address freelancer;
        uint64 reviewDeadline;
        State state;
        address arbitrator;
        uint96 amount;
        uint64 disputeDeadline;
        bytes32 workHash;
        string title;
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
    error InvalidPageSize();

    event JobCreated(
        uint256 indexed jobId,
        address indexed client,
        address indexed freelancer,
        address arbitrator,
        uint256 amount,
        uint256 deliveryDeadline,
        uint256 reviewPeriod,
        string title
    );
    event JobAccepted(uint256 indexed jobId, address indexed freelancer);
    event WorkSubmitted(uint256 indexed jobId, address indexed freelancer, bytes32 workHash, uint256 reviewDeadline);
    event JobCompleted(uint256 indexed jobId, address indexed freelancer, uint256 amount);
    event JobCancelled(uint256 indexed jobId, address indexed client, uint256 amount);
    event ClientRefunded(uint256 indexed jobId, address indexed freelancer, uint256 amount);
    event DisputeOpened(uint256 indexed jobId, address indexed openedBy, uint256 disputeDeadline);
    event DisputeResolved(uint256 indexed jobId, uint256 freelancerAmount, uint256 clientAmount);
    event DisputeExpired(uint256 indexed jobId, address indexed caller, uint256 freelancerAmount, uint256 clientAmount);
    event Withdrawal(address indexed account, uint256 amount);

    uint256 public constant MAX_TITLE_BYTES = 120;
    uint256 public constant MAX_DELIVERY_DELAY = 365 days;
    uint256 public constant MAX_REVIEW_PERIOD = 30 days;
    uint256 public constant ARBITRATION_PERIOD = 7 days;
    uint256 public constant MAX_PAGE_SIZE = 50;

    mapping(uint256 => StoredJob) private jobs;
    mapping(address => uint256) public balances;
    uint256 public jobCount;
    uint256 public totalLocked;
    uint256 public totalWithdrawable;
    bool private withdrawing;

    function createJob(
        address freelancer,
        address arbitrator,
        string calldata title,
        uint256 deliveryDeadline,
        uint256 reviewPeriod
    ) external payable returns (uint256 jobId) {
        if (
            freelancer == address(0) || arbitrator == address(0) ||
            freelancer == msg.sender || arbitrator == msg.sender || freelancer == arbitrator
        ) revert InvalidParticipants();
        if (bytes(title).length == 0 || bytes(title).length > MAX_TITLE_BYTES) revert InvalidTitle();
        if (msg.value == 0 || msg.value > type(uint96).max) revert InvalidAmount();
        if (
            deliveryDeadline <= block.timestamp ||
            deliveryDeadline - block.timestamp > MAX_DELIVERY_DELAY
        ) revert InvalidDeadline();
        if (reviewPeriod == 0 || reviewPeriod > MAX_REVIEW_PERIOD) revert InvalidReviewPeriod();

        jobId = jobCount++;
        StoredJob storage job = jobs[jobId];
        job.client = msg.sender;
        job.freelancer = freelancer;
        job.arbitrator = arbitrator;
        job.amount = uint96(msg.value);
        job.deliveryDeadline = uint64(deliveryDeadline);
        job.reviewPeriod = uint32(reviewPeriod);
        job.title = title;
        totalLocked += msg.value;

        emit JobCreated(jobId, msg.sender, freelancer, arbitrator, msg.value, deliveryDeadline, reviewPeriod, title);
    }

    function acceptJob(uint256 jobId) external {
        StoredJob storage job = _getJob(jobId);
        if (msg.sender != job.freelancer) revert Unauthorized();
        _requireState(job, State.Funded);
        if (block.timestamp > job.deliveryDeadline) revert DeadlinePassed();

        job.state = State.InProgress;
        emit JobAccepted(jobId, msg.sender);
    }

    function submitWork(uint256 jobId, bytes32 workHash) external {
        StoredJob storage job = _getJob(jobId);
        if (msg.sender != job.freelancer) revert Unauthorized();
        _requireState(job, State.InProgress);
        if (block.timestamp > job.deliveryDeadline) revert DeadlinePassed();
        if (workHash == bytes32(0)) revert InvalidWorkHash();

        job.workHash = workHash;
        job.reviewDeadline = uint64(block.timestamp + job.reviewPeriod);
        job.state = State.Submitted;
        emit WorkSubmitted(jobId, msg.sender, workHash, job.reviewDeadline);
    }

    function approveWork(uint256 jobId) external {
        StoredJob storage job = _getJob(jobId);
        if (msg.sender != job.client) revert Unauthorized();
        _requireState(job, State.Submitted);

        _settle(job, State.Completed, job.amount);
        emit JobCompleted(jobId, job.freelancer, job.amount);
    }

    function cancelJob(uint256 jobId) external {
        StoredJob storage job = _getJob(jobId);
        if (msg.sender != job.client) revert Unauthorized();
        _requireState(job, State.Funded);

        _settle(job, State.Cancelled, 0);
        emit JobCancelled(jobId, job.client, job.amount);
    }

    function refundExpiredJob(uint256 jobId) external {
        StoredJob storage job = _getJob(jobId);
        if (msg.sender != job.client) revert Unauthorized();
        _requireState(job, State.InProgress);
        if (block.timestamp <= job.deliveryDeadline) revert DeadlineNotReached();

        _settle(job, State.Cancelled, 0);
        emit JobCancelled(jobId, job.client, job.amount);
    }

    function refundClient(uint256 jobId) external {
        StoredJob storage job = _getJob(jobId);
        if (msg.sender != job.freelancer) revert Unauthorized();
        State state = job.state;
        if (
            state != State.Funded && state != State.InProgress &&
            state != State.Submitted && state != State.Disputed
        ) revert InvalidState();

        _settle(job, State.Cancelled, 0);
        emit ClientRefunded(jobId, msg.sender, job.amount);
    }

    function claimAfterDeadline(uint256 jobId) external {
        StoredJob storage job = _getJob(jobId);
        if (msg.sender != job.freelancer) revert Unauthorized();
        _requireState(job, State.Submitted);
        if (block.timestamp <= job.reviewDeadline) revert DeadlineNotReached();

        _settle(job, State.Completed, job.amount);
        emit JobCompleted(jobId, job.freelancer, job.amount);
    }

    function openDispute(uint256 jobId) external {
        StoredJob storage job = _getJob(jobId);
        if (msg.sender != job.client && msg.sender != job.freelancer) revert Unauthorized();
        _requireState(job, State.Submitted);
        if (block.timestamp > job.reviewDeadline) revert DeadlinePassed();

        job.state = State.Disputed;
        job.disputeDeadline = uint64(block.timestamp + ARBITRATION_PERIOD);
        emit DisputeOpened(jobId, msg.sender, job.disputeDeadline);
    }

    function resolveDispute(uint256 jobId, uint256 freelancerAmount) external {
        StoredJob storage job = _getJob(jobId);
        if (msg.sender != job.arbitrator) revert Unauthorized();
        _requireState(job, State.Disputed);
        if (block.timestamp > job.disputeDeadline) revert DeadlinePassed();
        if (freelancerAmount > job.amount) revert InvalidAllocation();

        _settle(job, State.Resolved, freelancerAmount);
        emit DisputeResolved(jobId, freelancerAmount, job.amount - freelancerAmount);
    }

    function expireDispute(uint256 jobId) external {
        StoredJob storage job = _getJob(jobId);
        if (msg.sender != job.client && msg.sender != job.freelancer) revert Unauthorized();
        _requireState(job, State.Disputed);
        if (block.timestamp <= job.disputeDeadline) revert DeadlineNotReached();

        uint256 freelancerAmount = job.amount / 2;
        _settle(job, State.Resolved, freelancerAmount);
        emit DisputeExpired(jobId, msg.sender, freelancerAmount, job.amount - freelancerAmount);
    }

    function withdraw() external {
        if (withdrawing) revert ReentrantCall();
        uint256 amount = balances[msg.sender];
        if (amount == 0) revert NothingToWithdraw();

        withdrawing = true;
        balances[msg.sender] = 0;
        totalWithdrawable -= amount;
        (bool sent, ) = payable(msg.sender).call{value: amount}("");
        if (!sent) revert TransferFailed();
        withdrawing = false;

        emit Withdrawal(msg.sender, amount);
    }

    function getJob(uint256 jobId) external view returns (Job memory) {
        return _view(_getJob(jobId));
    }

    function getJobs(uint256 offset, uint256 limit) external view returns (Job[] memory page) {
        if (limit == 0 || limit > MAX_PAGE_SIZE) revert InvalidPageSize();
        if (offset >= jobCount) return new Job[](0);

        uint256 count = jobCount - offset;
        if (count > limit) count = limit;
        page = new Job[](count);
        for (uint256 i = 0; i < count; i++) {
            page[i] = _view(jobs[offset + i]);
        }
    }

    function _getJob(uint256 jobId) private view returns (StoredJob storage job) {
        if (jobId >= jobCount) revert JobNotFound();
        return jobs[jobId];
    }

    function _view(StoredJob storage job) private view returns (Job memory) {
        return Job({
            client: job.client,
            freelancer: job.freelancer,
            arbitrator: job.arbitrator,
            amount: job.amount,
            deliveryDeadline: job.deliveryDeadline,
            reviewPeriod: job.reviewPeriod,
            reviewDeadline: job.reviewDeadline,
            disputeDeadline: job.disputeDeadline,
            title: job.title,
            workHash: job.workHash,
            state: job.state
        });
    }

    function _requireState(StoredJob storage job, State expected) private view {
        if (job.state != expected) revert InvalidState();
    }

    function _settle(StoredJob storage job, State finalState, uint256 freelancerAmount) private {
        job.state = finalState;
        totalLocked -= job.amount;
        totalWithdrawable += job.amount;
        balances[job.freelancer] += freelancerAmount;
        balances[job.client] += job.amount - freelancerAmount;
    }
}
