// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

contract ExitMarket is ReentrancyGuard {
    uint256 public constant PLATFORM_FEE_BPS = 1_000;
    uint256 public constant BPS_DENOMINATOR = 10_000;
    uint64 public constant NORMAL_BUILD_PERIOD = 30 days;
    uint64 public constant NORMAL_VOTE_PERIOD = 10 days;
    uint64 public constant DEMO_BUILD_PERIOD = 60 seconds;
    uint64 public constant DEMO_VOTE_PERIOD = 30 seconds;

    address public immutable treasury;
    uint256 public poolCount;

    enum OutcomeStatus {
        Pending,
        FailedNoSubmissions,
        FailedNoQuorum,
        FailedNoneQualify,
        Succeeded
    }

    struct PoolInput {
        string product;
        string problem;
        string replacement;
        string requirements;
        string category;
        string metadataURI;
        bytes32 metadataHash;
    }

    struct SubmissionInput {
        string projectName;
        string description;
        string requirementCoverage;
        string repository;
        string liveDemo;
        string video;
        string screenshotsURI;
        string metadataURI;
        bytes32 metadataHash;
    }

    struct Pool {
        address creator;
        string product;
        string problem;
        string replacement;
        string requirements;
        string category;
        string metadataURI;
        bytes32 metadataHash;
        uint64 createdAt;
        uint64 buildDeadline;
        uint64 votingDeadline;
        bool demo;
        uint256 totalCommitted;
        uint256 contributorCount;
        uint256 participatingWeight;
        uint256 submissionCount;
        bool finalized;
        bool succeeded;
        uint256 finalizedAt;
        uint256 winningSubmissionId;
    }

    struct Developer {
        bool registered;
        string metadataURI;
        bytes32 metadataHash;
        uint64 registeredAt;
    }

    struct Submission {
        address developer;
        string projectName;
        string description;
        string requirementCoverage;
        string repository;
        string liveDemo;
        string video;
        string screenshotsURI;
        string metadataURI;
        bytes32 metadataHash;
        uint64 createdAt;
        uint64 updatedAt;
        uint256 versionCount;
        bool exists;
    }

    struct SubmissionVersion {
        string metadataURI;
        bytes32 metadataHash;
        uint64 createdAt;
    }

    struct VoteRecord {
        bool hasVoted;
        uint256 choice;
    }

    mapping(uint256 => Pool) private pools;
    mapping(uint256 => mapping(address => uint256)) private contributions;
    mapping(uint256 => mapping(address => bool)) private refundClaimed;
    mapping(uint256 => mapping(address => Developer)) private developers;
    mapping(uint256 => mapping(address => uint256)) private developerSubmissionId;
    mapping(uint256 => mapping(uint256 => Submission)) private submissions;
    mapping(uint256 => mapping(uint256 => SubmissionVersion[])) private submissionVersions;
    mapping(uint256 => mapping(address => VoteRecord)) private votes;
    mapping(uint256 => mapping(uint256 => uint256)) private voteWeights;

    event PoolCreated(
        uint256 indexed poolId,
        address indexed creator,
        string product,
        string category,
        bool demo,
        uint64 buildDeadline,
        uint64 votingDeadline,
        string metadataURI,
        bytes32 metadataHash
    );
    event Committed(uint256 indexed poolId, address indexed contributor, uint256 amount, uint256 totalContribution);
    event DeveloperJoined(uint256 indexed poolId, address indexed developer, string metadataURI, bytes32 metadataHash);
    event ProjectSubmitted(
        uint256 indexed poolId,
        uint256 indexed submissionId,
        address indexed developer,
        string projectName,
        string metadataURI,
        bytes32 metadataHash
    );
    event SubmissionUpdated(
        uint256 indexed poolId,
        uint256 indexed submissionId,
        uint256 indexed version,
        string metadataURI,
        bytes32 metadataHash
    );
    event Voted(uint256 indexed poolId, address indexed voter, uint256 indexed choice, uint256 weight);
    event OutcomePreviewed(
        uint256 indexed poolId,
        OutcomeStatus status,
        uint256 winningSubmissionId,
        uint256 participatingWeight,
        uint256 totalCommitted,
        bool quorumMet
    );
    event Finalized(
        uint256 indexed poolId,
        OutcomeStatus status,
        uint256 indexed winningSubmissionId,
        uint256 payoutAmount,
        uint256 feeAmount
    );
    event RefundClaimed(uint256 indexed poolId, address indexed contributor, uint256 amount);

    error ZeroAddress();
    error PoolNotFound();
    error EmptyValue();
    error BuildPhaseClosed();
    error VotingClosed();
    error FinalizeTooEarly();
    error AlreadyFinalized();
    error NotFinalized();
    error PoolSucceeded();
    error OnlyTreasury();
    error AlreadyDeveloper();
    error DeveloperCannotContributeOrVote();
    error ContributorCannotDevelop();
    error NotDeveloper();
    error AlreadySubmitted();
    error SubmissionNotFound();
    error NoContribution();
    error RefundAlreadyClaimed();
    error TransferFailed();

    constructor(address treasury_) {
        if (treasury_ == address(0)) revert ZeroAddress();
        treasury = treasury_;
    }

    modifier onlyTreasury() {
        if (msg.sender != treasury) revert OnlyTreasury();
        _;
    }

    modifier poolExists(uint256 poolId) {
        if (poolId == 0 || poolId > poolCount) revert PoolNotFound();
        _;
    }

    function createPool(PoolInput calldata input) external payable nonReentrant returns (uint256 poolId) {
        poolId = _createPool(input, false, NORMAL_BUILD_PERIOD, NORMAL_VOTE_PERIOD);
        if (msg.value > 0) _commit(poolId, msg.sender, msg.value);
    }

    function createDemoPool(PoolInput calldata input)
        external
        payable
        onlyTreasury
        nonReentrant
        returns (uint256 poolId)
    {
        poolId = _createPool(input, true, DEMO_BUILD_PERIOD, DEMO_VOTE_PERIOD);
        if (msg.value > 0) _commit(poolId, msg.sender, msg.value);
    }

    function commit(uint256 poolId) external payable poolExists(poolId) nonReentrant {
        _commit(poolId, msg.sender, msg.value);
    }

    function joinAsDeveloper(uint256 poolId, string calldata developerMetadataURI, bytes32 metadataHash)
        external
        poolExists(poolId)
    {
        Pool storage pool = pools[poolId];
        _requireBuildOpen(pool);
        if (contributions[poolId][msg.sender] > 0) revert ContributorCannotDevelop();
        if (developers[poolId][msg.sender].registered) revert AlreadyDeveloper();

        developers[poolId][msg.sender] = Developer({
            registered: true,
            metadataURI: developerMetadataURI,
            metadataHash: metadataHash,
            registeredAt: uint64(block.timestamp)
        });

        emit DeveloperJoined(poolId, msg.sender, developerMetadataURI, metadataHash);
    }

    function submitProject(uint256 poolId, SubmissionInput calldata input)
        external
        poolExists(poolId)
        returns (uint256 submissionId)
    {
        Pool storage pool = pools[poolId];
        _requireBuildOpen(pool);
        if (!developers[poolId][msg.sender].registered) revert NotDeveloper();
        if (developerSubmissionId[poolId][msg.sender] != 0) revert AlreadySubmitted();

        submissionId = ++pool.submissionCount;
        developerSubmissionId[poolId][msg.sender] = submissionId;
        _writeSubmission(poolId, submissionId, msg.sender, input, true);

        emit ProjectSubmitted(poolId, submissionId, msg.sender, input.projectName, input.metadataURI, input.metadataHash);
    }

    function updateSubmission(uint256 poolId, SubmissionInput calldata input) external poolExists(poolId) {
        Pool storage pool = pools[poolId];
        _requireBuildOpen(pool);
        uint256 submissionId = developerSubmissionId[poolId][msg.sender];
        if (submissionId == 0) revert SubmissionNotFound();

        _writeSubmission(poolId, submissionId, msg.sender, input, false);
        emit SubmissionUpdated(
            poolId,
            submissionId,
            submissions[poolId][submissionId].versionCount,
            input.metadataURI,
            input.metadataHash
        );
    }

    function vote(uint256 poolId, uint256 choice) external poolExists(poolId) {
        Pool storage pool = pools[poolId];
        if (block.timestamp > pool.votingDeadline) revert VotingClosed();
        if (developers[poolId][msg.sender].registered) revert DeveloperCannotContributeOrVote();
        uint256 weight = contributions[poolId][msg.sender];
        if (weight == 0) revert NoContribution();
        if (choice != 0 && !submissions[poolId][choice].exists) revert SubmissionNotFound();

        VoteRecord storage record = votes[poolId][msg.sender];
        if (record.hasVoted) {
            voteWeights[poolId][record.choice] -= weight;
        } else {
            pool.participatingWeight += weight;
            record.hasVoted = true;
        }

        record.choice = choice;
        voteWeights[poolId][choice] += weight;

        emit Voted(poolId, msg.sender, choice, weight);
    }

    function previewOutcome(uint256 poolId)
        external
        poolExists(poolId)
        returns (
            OutcomeStatus status,
            uint256 winningSubmissionId,
            uint256 winningWeight,
            uint256 noneWeight,
            uint256 participatingWeight,
            uint256 totalCommitted,
            bool quorumMet,
            bool finalizable
        )
    {
        (status, winningSubmissionId, winningWeight, noneWeight, participatingWeight, totalCommitted, quorumMet) =
            _calculateOutcome(poolId);
        finalizable = block.timestamp > pools[poolId].votingDeadline && !pools[poolId].finalized;
        emit OutcomePreviewed(poolId, status, winningSubmissionId, participatingWeight, totalCommitted, quorumMet);
    }

    function previewOutcomeView(uint256 poolId)
        external
        view
        poolExists(poolId)
        returns (
            OutcomeStatus status,
            uint256 winningSubmissionId,
            uint256 winningWeight,
            uint256 noneWeight,
            uint256 participatingWeight,
            uint256 totalCommitted,
            bool quorumMet,
            bool finalizable
        )
    {
        (status, winningSubmissionId, winningWeight, noneWeight, participatingWeight, totalCommitted, quorumMet) =
            _calculateOutcome(poolId);
        finalizable = block.timestamp > pools[poolId].votingDeadline && !pools[poolId].finalized;
    }

    function finalize(uint256 poolId) external poolExists(poolId) nonReentrant {
        Pool storage pool = pools[poolId];
        if (block.timestamp <= pool.votingDeadline) revert FinalizeTooEarly();
        if (pool.finalized) revert AlreadyFinalized();

        (OutcomeStatus status, uint256 winningSubmissionId,,,,,) = _calculateOutcome(poolId);
        pool.finalized = true;
        pool.finalizedAt = block.timestamp;

        uint256 payoutAmount;
        uint256 feeAmount;
        if (status == OutcomeStatus.Succeeded) {
            pool.succeeded = true;
            pool.winningSubmissionId = winningSubmissionId;
            feeAmount = (pool.totalCommitted * PLATFORM_FEE_BPS) / BPS_DENOMINATOR;
            payoutAmount = pool.totalCommitted - feeAmount;
            emit Finalized(poolId, status, winningSubmissionId, payoutAmount, feeAmount);
            _sendValue(submissions[poolId][winningSubmissionId].developer, payoutAmount);
            _sendValue(treasury, feeAmount);
        } else {
            emit Finalized(poolId, status, 0, 0, 0);
        }
    }

    function claimRefund(uint256 poolId) external poolExists(poolId) nonReentrant {
        Pool storage pool = pools[poolId];
        if (!pool.finalized) revert NotFinalized();
        if (pool.succeeded) revert PoolSucceeded();
        uint256 amount = contributions[poolId][msg.sender];
        if (amount == 0) revert NoContribution();
        if (refundClaimed[poolId][msg.sender]) revert RefundAlreadyClaimed();

        refundClaimed[poolId][msg.sender] = true;
        emit RefundClaimed(poolId, msg.sender, amount);
        _sendValue(msg.sender, amount);
    }

    function getPool(uint256 poolId) external view poolExists(poolId) returns (Pool memory) {
        return pools[poolId];
    }

    function getSubmission(uint256 poolId, uint256 submissionId)
        external
        view
        poolExists(poolId)
        returns (Submission memory)
    {
        if (!submissions[poolId][submissionId].exists) revert SubmissionNotFound();
        return submissions[poolId][submissionId];
    }

    function getSubmissionVersion(uint256 poolId, uint256 submissionId, uint256 versionIndex)
        external
        view
        poolExists(poolId)
        returns (SubmissionVersion memory)
    {
        if (!submissions[poolId][submissionId].exists) revert SubmissionNotFound();
        return submissionVersions[poolId][submissionId][versionIndex];
    }

    function getDeveloper(uint256 poolId, address developer) external view poolExists(poolId) returns (Developer memory) {
        return developers[poolId][developer];
    }

    function getDeveloperSubmissionId(uint256 poolId, address developer) external view poolExists(poolId) returns (uint256) {
        return developerSubmissionId[poolId][developer];
    }

    function getContribution(uint256 poolId, address contributor) external view poolExists(poolId) returns (uint256) {
        return contributions[poolId][contributor];
    }

    function getVote(uint256 poolId, address voter) external view poolExists(poolId) returns (VoteRecord memory) {
        return votes[poolId][voter];
    }

    function getVoteWeight(uint256 poolId, uint256 choice) external view poolExists(poolId) returns (uint256) {
        return voteWeights[poolId][choice];
    }

    function hasClaimedRefund(uint256 poolId, address contributor) external view poolExists(poolId) returns (bool) {
        return refundClaimed[poolId][contributor];
    }

    function phaseOf(uint256 poolId) external view poolExists(poolId) returns (uint8) {
        Pool storage pool = pools[poolId];
        if (pool.finalized) return pool.succeeded ? 3 : 4;
        if (block.timestamp <= pool.buildDeadline) return 0;
        if (block.timestamp <= pool.votingDeadline) return 1;
        return 2;
    }

    function _createPool(PoolInput calldata input, bool demo, uint64 buildPeriod, uint64 votePeriod)
        private
        returns (uint256 poolId)
    {
        if (bytes(input.product).length == 0 || bytes(input.problem).length == 0 || bytes(input.replacement).length == 0) {
            revert EmptyValue();
        }

        poolId = ++poolCount;
        uint64 createdAt = uint64(block.timestamp);
        uint64 buildDeadline = createdAt + buildPeriod;
        uint64 votingDeadline = buildDeadline + votePeriod;

        Pool storage pool = pools[poolId];
        pool.creator = msg.sender;
        pool.product = input.product;
        pool.problem = input.problem;
        pool.replacement = input.replacement;
        pool.requirements = input.requirements;
        pool.category = input.category;
        pool.metadataURI = input.metadataURI;
        pool.metadataHash = input.metadataHash;
        pool.createdAt = createdAt;
        pool.buildDeadline = buildDeadline;
        pool.votingDeadline = votingDeadline;
        pool.demo = demo;

        emit PoolCreated(
            poolId,
            msg.sender,
            input.product,
            input.category,
            demo,
            buildDeadline,
            votingDeadline,
            input.metadataURI,
            input.metadataHash
        );
    }

    function _writeSubmission(
        uint256 poolId,
        uint256 submissionId,
        address developer,
        SubmissionInput calldata input,
        bool firstVersion
    ) private {
        Submission storage submission = submissions[poolId][submissionId];
        if (firstVersion) {
            submission.developer = developer;
            submission.createdAt = uint64(block.timestamp);
            submission.exists = true;
        }
        submission.projectName = input.projectName;
        submission.description = input.description;
        submission.requirementCoverage = input.requirementCoverage;
        submission.repository = input.repository;
        submission.liveDemo = input.liveDemo;
        submission.video = input.video;
        submission.screenshotsURI = input.screenshotsURI;
        submission.metadataURI = input.metadataURI;
        submission.metadataHash = input.metadataHash;
        submission.updatedAt = uint64(block.timestamp);
        submission.versionCount += 1;
        submissionVersions[poolId][submissionId].push(
            SubmissionVersion({metadataURI: input.metadataURI, metadataHash: input.metadataHash, createdAt: uint64(block.timestamp)})
        );
    }

    function _commit(uint256 poolId, address contributor, uint256 amount) private {
        if (amount == 0) revert EmptyValue();
        Pool storage pool = pools[poolId];
        _requireBuildOpen(pool);
        if (developers[poolId][contributor].registered) revert DeveloperCannotContributeOrVote();

        if (contributions[poolId][contributor] == 0) pool.contributorCount += 1;
        contributions[poolId][contributor] += amount;
        pool.totalCommitted += amount;

        VoteRecord storage record = votes[poolId][contributor];
        if (record.hasVoted) {
            pool.participatingWeight += amount;
            voteWeights[poolId][record.choice] += amount;
        }

        emit Committed(poolId, contributor, amount, contributions[poolId][contributor]);
    }

    function _calculateOutcome(uint256 poolId)
        private
        view
        returns (
            OutcomeStatus status,
            uint256 winningSubmissionId,
            uint256 winningWeight,
            uint256 noneWeight,
            uint256 participatingWeight,
            uint256 totalCommitted,
            bool quorumMet
        )
    {
        Pool storage pool = pools[poolId];
        totalCommitted = pool.totalCommitted;
        participatingWeight = pool.participatingWeight;
        noneWeight = voteWeights[poolId][0];
        quorumMet = totalCommitted > 0 && participatingWeight * 2 >= totalCommitted;

        if (pool.submissionCount == 0) {
            status = OutcomeStatus.FailedNoSubmissions;
            return (status, 0, 0, noneWeight, participatingWeight, totalCommitted, quorumMet);
        }

        if (!quorumMet) {
            status = OutcomeStatus.FailedNoQuorum;
            return (status, 0, 0, noneWeight, participatingWeight, totalCommitted, quorumMet);
        }

        for (uint256 submissionId = 1; submissionId <= pool.submissionCount; submissionId++) {
            uint256 weight = voteWeights[poolId][submissionId];
            if (weight > winningWeight) {
                winningWeight = weight;
                winningSubmissionId = submissionId;
            }
        }

        if (noneWeight >= winningWeight) {
            status = OutcomeStatus.FailedNoneQualify;
            return (status, 0, winningWeight, noneWeight, participatingWeight, totalCommitted, quorumMet);
        }

        status = OutcomeStatus.Succeeded;
    }

    function _requireBuildOpen(Pool storage pool) private view {
        if (block.timestamp > pool.buildDeadline) revert BuildPhaseClosed();
        if (pool.finalized) revert AlreadyFinalized();
    }

    function _sendValue(address to, uint256 amount) private {
        if (amount == 0) return;
        (bool ok,) = to.call{value: amount}("");
        if (!ok) revert TransferFailed();
    }
}