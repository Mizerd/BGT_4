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

    // Saugykloje užima 6 lizdus: 5 fiksuotus (0–4) ir pavadinimo lizdą (5).
    // Ilgesnis nei 31 baito pavadinimas naudoja papildomus lizdus.
    // createJob įrašo 4 iš jų: 0, 1, 2 ir pavadinimo; 3 ir 4 lieka nuliniai.
    // getJob ir getJobs grąžina išplėstą Job struktūrą.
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

    mapping(uint256 => StoredJob) private darbai;
    mapping(address => uint256) public balances;
    uint256 public jobCount;
    uint256 public totalLocked;
    uint256 public totalWithdrawable;
    bool private vykstaIsmokejimas;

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

        jobId = jobCount;
        jobCount++;
        StoredJob storage darbas = darbai[jobId];
        darbas.client = msg.sender;
        darbas.freelancer = freelancer;
        darbas.arbitrator = arbitrator;
        darbas.amount = uint96(msg.value);
        darbas.deliveryDeadline = uint64(deliveryDeadline);
        darbas.reviewPeriod = uint32(reviewPeriod);
        darbas.title = title;
        totalLocked += msg.value;

        emit JobCreated(jobId, msg.sender, freelancer, arbitrator, msg.value, deliveryDeadline, reviewPeriod, title);
    }

    function acceptJob(uint256 jobId) external {
        StoredJob storage darbas = gautiDarboIrasa(jobId);
        if (msg.sender != darbas.freelancer) revert Unauthorized();
        tikrintiBusena(darbas, State.Funded);
        if (block.timestamp > darbas.deliveryDeadline) revert DeadlinePassed();

        darbas.state = State.InProgress;
        emit JobAccepted(jobId, msg.sender);
    }

    function submitWork(uint256 jobId, bytes32 workHash) external {
        StoredJob storage darbas = gautiDarboIrasa(jobId);
        if (msg.sender != darbas.freelancer) revert Unauthorized();
        tikrintiBusena(darbas, State.InProgress);
        if (block.timestamp > darbas.deliveryDeadline) revert DeadlinePassed();
        if (workHash == bytes32(0)) revert InvalidWorkHash();

        darbas.workHash = workHash;
        darbas.reviewDeadline = uint64(block.timestamp + darbas.reviewPeriod);
        darbas.state = State.Submitted;
        emit WorkSubmitted(jobId, msg.sender, workHash, darbas.reviewDeadline);
    }

    function approveWork(uint256 jobId) external {
        StoredJob storage darbas = gautiDarboIrasa(jobId);
        if (msg.sender != darbas.client) revert Unauthorized();
        tikrintiBusena(darbas, State.Submitted);

        priskirtiLesasDalyviams(darbas, State.Completed, darbas.amount);
        emit JobCompleted(jobId, darbas.freelancer, darbas.amount);
    }

    function cancelJob(uint256 jobId) external {
        StoredJob storage darbas = gautiDarboIrasa(jobId);
        if (msg.sender != darbas.client) revert Unauthorized();
        tikrintiBusena(darbas, State.Funded);

        priskirtiLesasDalyviams(darbas, State.Cancelled, 0);
        emit JobCancelled(jobId, darbas.client, darbas.amount);
    }

    function refundExpiredJob(uint256 jobId) external {
        StoredJob storage darbas = gautiDarboIrasa(jobId);
        if (msg.sender != darbas.client) revert Unauthorized();
        tikrintiBusena(darbas, State.InProgress);
        if (block.timestamp <= darbas.deliveryDeadline) revert DeadlineNotReached();

        priskirtiLesasDalyviams(darbas, State.Cancelled, 0);
        emit JobCancelled(jobId, darbas.client, darbas.amount);
    }

    function refundClient(uint256 jobId) external {
        StoredJob storage darbas = gautiDarboIrasa(jobId);
        if (msg.sender != darbas.freelancer) revert Unauthorized();
        State dabartineBusena = darbas.state;
        if (
            dabartineBusena != State.Funded && dabartineBusena != State.InProgress &&
            dabartineBusena != State.Submitted && dabartineBusena != State.Disputed
        ) revert InvalidState();

        priskirtiLesasDalyviams(darbas, State.Cancelled, 0);
        emit ClientRefunded(jobId, msg.sender, darbas.amount);
    }

    function claimAfterDeadline(uint256 jobId) external {
        StoredJob storage darbas = gautiDarboIrasa(jobId);
        if (msg.sender != darbas.freelancer) revert Unauthorized();
        tikrintiBusena(darbas, State.Submitted);
        if (block.timestamp <= darbas.reviewDeadline) revert DeadlineNotReached();

        priskirtiLesasDalyviams(darbas, State.Completed, darbas.amount);
        emit JobCompleted(jobId, darbas.freelancer, darbas.amount);
    }

    function openDispute(uint256 jobId) external {
        StoredJob storage darbas = gautiDarboIrasa(jobId);
        if (msg.sender != darbas.client && msg.sender != darbas.freelancer) revert Unauthorized();
        tikrintiBusena(darbas, State.Submitted);
        if (block.timestamp > darbas.reviewDeadline) revert DeadlinePassed();

        darbas.state = State.Disputed;
        darbas.disputeDeadline = uint64(block.timestamp + ARBITRATION_PERIOD);
        emit DisputeOpened(jobId, msg.sender, darbas.disputeDeadline);
    }

    function resolveDispute(uint256 jobId, uint256 freelancerAmount) external {
        StoredJob storage darbas = gautiDarboIrasa(jobId);
        if (msg.sender != darbas.arbitrator) revert Unauthorized();
        tikrintiBusena(darbas, State.Disputed);
        if (block.timestamp > darbas.disputeDeadline) revert DeadlinePassed();
        if (freelancerAmount > darbas.amount) revert InvalidAllocation();

        priskirtiLesasDalyviams(darbas, State.Resolved, freelancerAmount);
        emit DisputeResolved(jobId, freelancerAmount, darbas.amount - freelancerAmount);
    }

    function expireDispute(uint256 jobId) external {
        StoredJob storage darbas = gautiDarboIrasa(jobId);
        if (msg.sender != darbas.client && msg.sender != darbas.freelancer) revert Unauthorized();
        tikrintiBusena(darbas, State.Disputed);
        if (block.timestamp <= darbas.disputeDeadline) revert DeadlineNotReached();

        uint256 vykdytojoDalis = darbas.amount / 2;
        priskirtiLesasDalyviams(darbas, State.Resolved, vykdytojoDalis);
        emit DisputeExpired(jobId, msg.sender, vykdytojoDalis, darbas.amount - vykdytojoDalis);
    }

    function withdraw() external {
        if (vykstaIsmokejimas) revert ReentrantCall();
        uint256 ismokamaSuma = balances[msg.sender];
        if (ismokamaSuma == 0) revert NothingToWithdraw();

        vykstaIsmokejimas = true;
        balances[msg.sender] = 0;
        totalWithdrawable -= ismokamaSuma;
        (bool lesosPervestos, ) = payable(msg.sender).call{value: ismokamaSuma}("");
        if (!lesosPervestos) revert TransferFailed();
        vykstaIsmokejimas = false;

        emit Withdrawal(msg.sender, ismokamaSuma);
    }

    function getJob(uint256 jobId) external view returns (Job memory) {
        return gautiDarboDuomenis(gautiDarboIrasa(jobId));
    }

    function getJobs(uint256 offset, uint256 limit) external view returns (Job[] memory page) {
        if (limit == 0 || limit > MAX_PAGE_SIZE) revert InvalidPageSize();
        if (offset >= jobCount) return new Job[](0);

        uint256 puslapioDydis = jobCount - offset;
        if (puslapioDydis > limit) puslapioDydis = limit;
        page = new Job[](puslapioDydis);
        for (uint256 i = 0; i < puslapioDydis; i++) {
            page[i] = gautiDarboDuomenis(darbai[offset + i]);
        }
    }

    function gautiDarboIrasa(uint256 jobId) private view returns (StoredJob storage darbas) {
        if (jobId >= jobCount) revert JobNotFound();
        return darbai[jobId];
    }

    function gautiDarboDuomenis(StoredJob storage darbas) private view returns (Job memory) {
        return Job({
            client: darbas.client,
            freelancer: darbas.freelancer,
            arbitrator: darbas.arbitrator,
            amount: darbas.amount,
            deliveryDeadline: darbas.deliveryDeadline,
            reviewPeriod: darbas.reviewPeriod,
            reviewDeadline: darbas.reviewDeadline,
            disputeDeadline: darbas.disputeDeadline,
            title: darbas.title,
            workHash: darbas.workHash,
            state: darbas.state
        });
    }

    function tikrintiBusena(StoredJob storage darbas, State laukiamaBusena) private view {
        if (darbas.state != laukiamaBusena) revert InvalidState();
    }

    function priskirtiLesasDalyviams(StoredJob storage darbas, State galutineBusena, uint256 vykdytojoDalis) private {
        darbas.state = galutineBusena;
        totalLocked -= darbas.amount;
        totalWithdrawable += darbas.amount;
        balances[darbas.freelancer] += vykdytojoDalis;
        uint256 uzsakovoDalis = darbas.amount - vykdytojoDalis;
        balances[darbas.client] += uzsakovoDalis;
    }
}
