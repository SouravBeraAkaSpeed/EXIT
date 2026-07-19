import { expect } from "chai";
import { ethers } from "hardhat";
import { time } from "@nomicfoundation/hardhat-network-helpers";

const ZERO_HASH = ethers.ZeroHash;
const MON = ethers.parseEther("1");

enum OutcomeStatus {
  Pending,
  FailedNoSubmissions,
  FailedNoQuorum,
  FailedNoneQualify,
  Succeeded,
}

function poolInput(overrides: Partial<ReturnType<typeof basePoolInput>> = {}) {
  return { ...basePoolInput(), ...overrides };
}

function basePoolInput() {
  return {
    product: "AcmeDesk",
    problem: "Users hate the lock-in, opaque pricing and hostile export flow.",
    replacement: "A portable, open-source support desk with clean exports.",
    requirements: "Import AcmeDesk data; publish an API; support shared inbox and SLA reports.",
    category: "SaaS",
    metadataURI: "ipfs://pool",
    metadataHash: ZERO_HASH,
  };
}

function submissionInput(overrides: Partial<ReturnType<typeof baseSubmissionInput>> = {}) {
  return { ...baseSubmissionInput(), ...overrides };
}

function baseSubmissionInput() {
  return {
    projectName: "OpenDesk Exit",
    description: "A working replacement for AcmeDesk.",
    requirementCoverage: "Covers import, API, shared inbox and reports.",
    repository: "https://github.com/exit/opendesk",
    liveDemo: "https://opendesk.example",
    video: "https://opendesk.example/demo",
    screenshotsURI: "ipfs://screens",
    metadataURI: "ipfs://submission-v1",
    metadataHash: ZERO_HASH,
  };
}

async function deployMarket() {
  const [treasury, creator, contributor, contributorTwo, developer, developerTwo, finalizer] = await ethers.getSigners();
  const market = await ethers.deployContract("ExitMarket", [treasury.address]);
  return { market, treasury, creator, contributor, contributorTwo, developer, developerTwo, finalizer };
}

async function createPool(market: any, creator: any, value = 0n) {
  const tx = await market.connect(creator).createPool(poolInput(), { value });
  await tx.wait();
  return await market.poolCount();
}

async function createDemoPool(market: any, treasury: any, value = 0n) {
  const tx = await market.connect(treasury).createDemoPool(poolInput(), { value });
  await tx.wait();
  return await market.poolCount();
}

async function addSubmission(market: any, poolId: bigint, developer: any, name = "OpenDesk Exit") {
  await market.connect(developer).joinAsDeveloper(poolId, "ipfs://developer", ZERO_HASH);
  await market.connect(developer).submitProject(poolId, submissionInput({ projectName: name }));
  return await market.getDeveloperSubmissionId(poolId, developer.address);
}

async function finish(pool: any) {
  await time.increaseTo(Number(pool.votingDeadline) + 1);
}

describe("ExitMarket", function () {
  it("sets normal and demo deadlines and restricts demo creation", async function () {
    const { market, treasury, creator } = await deployMarket();

    const normalId = await createPool(market, creator);
    const normal = await market.getPool(normalId);
    expect(normal.demo).to.equal(false);
    expect(normal.buildDeadline - normal.createdAt).to.equal(30n * 24n * 60n * 60n);
    expect(normal.votingDeadline - normal.buildDeadline).to.equal(10n * 24n * 60n * 60n);

    await expect(market.connect(creator).createDemoPool(poolInput())).to.be.revertedWithCustomError(market, "OnlyTreasury");

    const demoId = await createDemoPool(market, treasury);
    const demo = await market.getPool(demoId);
    expect(demo.demo).to.equal(true);
    expect(demo.buildDeadline - demo.createdAt).to.equal(60n);
    expect(demo.votingDeadline - demo.buildDeadline).to.equal(30n);
  });

  it("records initial commitments, top-ups and role exclusions", async function () {
    const { market, creator, contributor, developer } = await deployMarket();
    const poolId = await createPool(market, creator, MON);

    expect(await market.getContribution(poolId, creator.address)).to.equal(MON);
    let pool = await market.getPool(poolId);
    expect(pool.totalCommitted).to.equal(MON);
    expect(pool.contributorCount).to.equal(1n);

    await market.connect(contributor).commit(poolId, { value: 2n * MON });
    await market.connect(contributor).commit(poolId, { value: MON });
    expect(await market.getContribution(poolId, contributor.address)).to.equal(3n * MON);
    pool = await market.getPool(poolId);
    expect(pool.totalCommitted).to.equal(4n * MON);
    expect(pool.contributorCount).to.equal(2n);

    await expect(market.connect(contributor).joinAsDeveloper(poolId, "ipfs://dev", ZERO_HASH)).to.be.revertedWithCustomError(
      market,
      "ContributorCannotDevelop",
    );

    await market.connect(developer).joinAsDeveloper(poolId, "ipfs://dev", ZERO_HASH);
    await expect(market.connect(developer).commit(poolId, { value: MON })).to.be.revertedWithCustomError(
      market,
      "DeveloperCannotContributeOrVote",
    );
    await expect(market.connect(developer).vote(poolId, 0)).to.be.revertedWithCustomError(
      market,
      "DeveloperCannotContributeOrVote",
    );
  });

  it("allows one submission, versioned updates and build-deadline enforcement", async function () {
    const { market, treasury, developer } = await deployMarket();
    const poolId = await createDemoPool(market, treasury);

    await market.connect(developer).joinAsDeveloper(poolId, "ipfs://dev", ZERO_HASH);
    await market.connect(developer).submitProject(poolId, submissionInput());
    await expect(market.connect(developer).submitProject(poolId, submissionInput())).to.be.revertedWithCustomError(
      market,
      "AlreadySubmitted",
    );

    await market.connect(developer).updateSubmission(poolId, submissionInput({ metadataURI: "ipfs://submission-v2" }));
    const submission = await market.getSubmission(poolId, 1);
    expect(submission.versionCount).to.equal(2n);
    expect(submission.metadataURI).to.equal("ipfs://submission-v2");
    expect((await market.getSubmissionVersion(poolId, 1, 0)).metadataURI).to.equal("ipfs://submission-v1");
    expect((await market.getSubmissionVersion(poolId, 1, 1)).metadataURI).to.equal("ipfs://submission-v2");

    const pool = await market.getPool(poolId);
    await time.increaseTo(Number(pool.buildDeadline) + 1);
    await expect(market.connect(developer).updateSubmission(poolId, submissionInput())).to.be.revertedWithCustomError(
      market,
      "BuildPhaseClosed",
    );
    await expect(market.connect(treasury).commit(poolId, { value: MON })).to.be.revertedWithCustomError(
      market,
      "BuildPhaseClosed",
    );
  });

  it("uses contribution-weighted votes, vote changes and post-vote top-ups", async function () {
    const { market, treasury, contributor, contributorTwo, developer } = await deployMarket();
    const poolId = await createDemoPool(market, treasury);
    await addSubmission(market, poolId, developer);

    await market.connect(contributor).commit(poolId, { value: 2n * MON });
    await market.connect(contributorTwo).commit(poolId, { value: MON });
    await market.connect(contributor).vote(poolId, 1);
    expect(await market.getVoteWeight(poolId, 1)).to.equal(2n * MON);

    await market.connect(contributor).commit(poolId, { value: MON });
    expect(await market.getVoteWeight(poolId, 1)).to.equal(3n * MON);
    expect((await market.getPool(poolId)).participatingWeight).to.equal(3n * MON);

    await market.connect(contributor).vote(poolId, 0);
    expect(await market.getVoteWeight(poolId, 1)).to.equal(0n);
    expect(await market.getVoteWeight(poolId, 0)).to.equal(3n * MON);
    expect((await market.getPool(poolId)).participatingWeight).to.equal(3n * MON);
  });

  it("accepts the exact 50 percent quorum boundary", async function () {
    const { market, treasury, contributor, contributorTwo, developer, finalizer } = await deployMarket();
    const poolId = await createDemoPool(market, treasury);
    await addSubmission(market, poolId, developer);
    await market.connect(contributor).commit(poolId, { value: MON });
    await market.connect(contributorTwo).commit(poolId, { value: MON });
    await market.connect(contributor).vote(poolId, 1);

    const pool = await market.getPool(poolId);
    await finish(pool);
    const preview = await market.previewOutcomeView(poolId);
    expect(preview.quorumMet).to.equal(true);
    expect(preview.status).to.equal(OutcomeStatus.Succeeded);
    await expect(market.connect(finalizer).finalize(poolId)).to.emit(market, "Finalized");
  });

  it("lets None qualify win ties and resolves project ties by earlier submission", async function () {
    const { market, treasury, contributor, contributorTwo, developer, developerTwo, finalizer } = await deployMarket();

    const nonePoolId = await createDemoPool(market, treasury);
    await addSubmission(market, nonePoolId, developer);
    await market.connect(contributor).commit(nonePoolId, { value: MON });
    await market.connect(contributorTwo).commit(nonePoolId, { value: MON });
    await market.connect(contributor).vote(nonePoolId, 1);
    await market.connect(contributorTwo).vote(nonePoolId, 0);
    await finish(await market.getPool(nonePoolId));
    expect((await market.previewOutcomeView(nonePoolId)).status).to.equal(OutcomeStatus.FailedNoneQualify);
    await market.connect(finalizer).finalize(nonePoolId);
    expect((await market.getPool(nonePoolId)).succeeded).to.equal(false);

    const tiePoolId = await createDemoPool(market, treasury);
    await addSubmission(market, tiePoolId, developer, "First");
    await addSubmission(market, tiePoolId, developerTwo, "Second");
    await market.connect(contributor).commit(tiePoolId, { value: MON });
    await market.connect(contributorTwo).commit(tiePoolId, { value: MON });
    await market.connect(contributor).vote(tiePoolId, 1);
    await market.connect(contributorTwo).vote(tiePoolId, 2);
    await finish(await market.getPool(tiePoolId));
    const preview = await market.previewOutcomeView(tiePoolId);
    expect(preview.status).to.equal(OutcomeStatus.Succeeded);
    expect(preview.winningSubmissionId).to.equal(1n);
  });

  it("refunds failed pools for no submissions, no votes and no quorum, with double-claim prevention", async function () {
    const { market, treasury, contributor, contributorTwo, developer, finalizer } = await deployMarket();

    const noSubmissionPool = await createDemoPool(market, treasury);
    await market.connect(contributor).commit(noSubmissionPool, { value: MON });
    await market.connect(contributor).vote(noSubmissionPool, 0);
    await finish(await market.getPool(noSubmissionPool));
    expect((await market.previewOutcomeView(noSubmissionPool)).status).to.equal(OutcomeStatus.FailedNoSubmissions);
    await market.connect(finalizer).finalize(noSubmissionPool);
    await expect(market.connect(contributor).claimRefund(noSubmissionPool)).to.changeEtherBalance(contributor, MON);
    await expect(market.connect(contributor).claimRefund(noSubmissionPool)).to.be.revertedWithCustomError(
      market,
      "RefundAlreadyClaimed",
    );

    const noVotePool = await createDemoPool(market, treasury);
    await addSubmission(market, noVotePool, developer);
    await market.connect(contributor).commit(noVotePool, { value: MON });
    await finish(await market.getPool(noVotePool));
    expect((await market.previewOutcomeView(noVotePool)).status).to.equal(OutcomeStatus.FailedNoQuorum);
    await market.connect(finalizer).finalize(noVotePool);

    const noQuorumPool = await createDemoPool(market, treasury);
    await addSubmission(market, noQuorumPool, developer);
    await market.connect(contributor).commit(noQuorumPool, { value: MON });
    await market.connect(contributorTwo).commit(noQuorumPool, { value: 2n * MON });
    await market.connect(contributor).vote(noQuorumPool, 1);
    await finish(await market.getPool(noQuorumPool));
    const preview = await market.previewOutcomeView(noQuorumPool);
    expect(preview.quorumMet).to.equal(false);
    expect(preview.status).to.equal(OutcomeStatus.FailedNoQuorum);
  });

  it("pays the winner 90 percent and treasury 10 percent, then blocks double settlement", async function () {
    const { market, treasury, contributor, developer, finalizer } = await deployMarket();
    const poolId = await createDemoPool(market, treasury);
    await addSubmission(market, poolId, developer);
    await market.connect(contributor).commit(poolId, { value: 10n * MON });
    await market.connect(contributor).vote(poolId, 1);
    await finish(await market.getPool(poolId));

    await expect(market.connect(finalizer).finalize(poolId)).to.changeEtherBalances(
      [developer, treasury],
      [9n * MON, MON],
    );
    const pool = await market.getPool(poolId);
    expect(pool.succeeded).to.equal(true);
    expect(pool.winningSubmissionId).to.equal(1n);

    await expect(market.connect(finalizer).finalize(poolId)).to.be.revertedWithCustomError(market, "AlreadyFinalized");
    await expect(market.connect(contributor).claimRefund(poolId)).to.be.revertedWithCustomError(market, "PoolSucceeded");
  });

  it("reverts failed payouts and blocks reentrant finalize attempts", async function () {
    const { market, treasury, contributor, finalizer } = await deployMarket();

    const RejectFactory = await ethers.getContractFactory("RejectEtherDeveloper");
    const rejector = await RejectFactory.deploy();
    const rejectPoolId = await createDemoPool(market, treasury);
    await rejector.joinAndSubmit(await market.getAddress(), rejectPoolId);
    await market.connect(contributor).commit(rejectPoolId, { value: MON });
    await market.connect(contributor).vote(rejectPoolId, 1);
    await finish(await market.getPool(rejectPoolId));
    await expect(market.connect(finalizer).finalize(rejectPoolId)).to.be.revertedWithCustomError(market, "TransferFailed");
    expect((await market.getPool(rejectPoolId)).finalized).to.equal(false);

    const ReenterFactory = await ethers.getContractFactory("ReenteringDeveloper");
    const reentering = await ReenterFactory.deploy();
    const reenterPoolId = await createDemoPool(market, treasury);
    await reentering.joinAndSubmit(await market.getAddress(), reenterPoolId);
    await market.connect(contributor).commit(reenterPoolId, { value: MON });
    await market.connect(contributor).vote(reenterPoolId, 1);
    await finish(await market.getPool(reenterPoolId));
    await expect(market.connect(finalizer).finalize(reenterPoolId)).to.changeEtherBalances(
      [reentering, treasury],
      [(9n * MON) / 10n, MON / 10n],
    );
    expect(await reentering.attempted()).to.equal(true);
    expect((await market.getPool(reenterPoolId)).finalized).to.equal(true);
  });
});