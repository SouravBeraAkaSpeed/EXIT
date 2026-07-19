import { ethers, run } from "hardhat";
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

async function main() {
  const [deployer] = await ethers.getSigners();
  const treasury = process.env.EXIT_TREASURY || deployer.address;

  console.log(`Deploying ExitMarket from ${deployer.address}`);
  console.log(`Treasury/admin: ${treasury}`);

  const ExitMarket = await ethers.getContractFactory("ExitMarket");
  const contract = await ExitMarket.deploy(treasury);
  await contract.waitForDeployment();

  const address = await contract.getAddress();
  const network = await ethers.provider.getNetwork();
  console.log(`ExitMarket deployed to ${address} on chain ${network.chainId}`);

  const outDir = join(__dirname, "..", "deployments");
  mkdirSync(outDir, { recursive: true });
  writeFileSync(
    join(outDir, `${network.chainId}.json`),
    JSON.stringify(
      {
        chainId: Number(network.chainId),
        address,
        treasury,
        deployedBy: deployer.address,
        deployedAt: new Date().toISOString(),
      },
      null,
      2,
    ),
  );

  if (process.env.VERIFY === "true") {
    console.log("Waiting before verification...");
    await new Promise((resolve) => setTimeout(resolve, 20_000));
    await run("verify:verify", { address, constructorArguments: [treasury] });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
