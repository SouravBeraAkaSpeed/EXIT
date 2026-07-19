import { ethers } from "hardhat";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

async function main() {
  const [admin] = await ethers.getSigners();
  const network = await ethers.provider.getNetwork();
  const deploymentPath = join(__dirname, "..", "deployments", `${network.chainId}.json`);
  const address = process.env.EXIT_MARKET_ADDRESS || (existsSync(deploymentPath) ? JSON.parse(readFileSync(deploymentPath, "utf8")).address : undefined);

  if (!address) {
    throw new Error("Set EXIT_MARKET_ADDRESS or deploy ExitMarket first.");
  }

  const commitment = process.env.DEMO_COMMITMENT_MON ? ethers.parseEther(process.env.DEMO_COMMITMENT_MON) : 0n;
  const market = await ethers.getContractAt("ExitMarket", address);
  const tx = await market.connect(admin).createDemoPool(
    {
      product: process.env.DEMO_PRODUCT || "AcmeDesk",
      problem:
        process.env.DEMO_PROBLEM ||
        "Users hate the lock-in, opaque pricing and hostile export flow. They want a credible exit.",
      replacement:
        process.env.DEMO_REPLACEMENT ||
        "A portable, open-source support desk with clean exports, shared inbox and SLA reporting.",
      requirements:
        process.env.DEMO_REQUIREMENTS ||
        "Import AcmeDesk data; publish an API; support shared inbox; include SLA reports; ship a live demo.",
      category: process.env.DEMO_CATEGORY || "SaaS",
      metadataURI: process.env.DEMO_METADATA_URI || "ipfs://demo-exit-pool",
      metadataHash: process.env.DEMO_METADATA_HASH || ethers.ZeroHash,
    },
    { value: commitment },
  );
  const receipt = await tx.wait();
  const poolId = await market.poolCount();
  console.log(`Created demo pool ${poolId} at ${address}`);
  console.log(`Tx: ${receipt?.hash}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});