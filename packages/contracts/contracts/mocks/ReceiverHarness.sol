// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IExitMarketReceiverHarness {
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

    function joinAsDeveloper(uint256 poolId, string calldata developerMetadataURI, bytes32 metadataHash) external;
    function submitProject(uint256 poolId, SubmissionInput calldata input) external returns (uint256);
    function finalize(uint256 poolId) external;
}

contract RejectEtherDeveloper {
    function joinAndSubmit(address market, uint256 poolId) external {
        IExitMarketReceiverHarness exitMarket = IExitMarketReceiverHarness(market);
        exitMarket.joinAsDeveloper(poolId, "ipfs://reject-dev", bytes32(0));
        exitMarket.submitProject(
            poolId,
            IExitMarketReceiverHarness.SubmissionInput({
                projectName: "Rejecting EXIT",
                description: "A submission whose wallet rejects native MON payouts.",
                requirementCoverage: "covers all requirements",
                repository: "https://github.com/exit/rejecting",
                liveDemo: "https://rejecting.example",
                video: "https://rejecting.example/video",
                screenshotsURI: "ipfs://rejecting-screens",
                metadataURI: "ipfs://rejecting-submission",
                metadataHash: bytes32(0)
            })
        );
    }

    receive() external payable {
        revert("rejecting payout");
    }
}

contract ReenteringDeveloper {
    address public market;
    uint256 public poolId;
    bool public attempted;

    function joinAndSubmit(address market_, uint256 poolId_) external {
        market = market_;
        poolId = poolId_;
        IExitMarketReceiverHarness exitMarket = IExitMarketReceiverHarness(market_);
        exitMarket.joinAsDeveloper(poolId_, "ipfs://reenter-dev", bytes32(0));
        exitMarket.submitProject(
            poolId_,
            IExitMarketReceiverHarness.SubmissionInput({
                projectName: "Reentering EXIT",
                description: "A submission whose wallet tries to reenter finalize during payout.",
                requirementCoverage: "covers all requirements",
                repository: "https://github.com/exit/reentering",
                liveDemo: "https://reentering.example",
                video: "https://reentering.example/video",
                screenshotsURI: "ipfs://reentering-screens",
                metadataURI: "ipfs://reentering-submission",
                metadataHash: bytes32(0)
            })
        );
    }

    receive() external payable {
        if (!attempted) {
            attempted = true;
            (bool ok,) = market.call(abi.encodeWithSignature("finalize(uint256)", poolId));
            ok;
        }
    }
}