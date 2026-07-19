import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const root = join(__dirname, "..", "..", "..");
const artifactPath = join(__dirname, "..", "artifacts", "contracts", "ExitMarket.sol", "ExitMarket.json");
const webOutDir = join(root, "apps", "web", "src", "contracts");
const monadDeployment = join(__dirname, "..", "deployments", "10143.json");

const artifact = JSON.parse(readFileSync(artifactPath, "utf8"));
const deployment = existsSync(monadDeployment)
  ? JSON.parse(readFileSync(monadDeployment, "utf8"))
  : { chainId: 10143, address: "0x0000000000000000000000000000000000000000" };

mkdirSync(webOutDir, { recursive: true });
writeFileSync(
  join(webOutDir, "exitMarket.ts"),
  `export const exitMarketAbi = ${JSON.stringify(artifact.abi, null, 2)} as const;\n\n` +
    `export const exitMarketAddress = "${deployment.address}" as const;\n` +
    `export const exitMarketChainId = ${deployment.chainId} as const;\n`,
);
console.log(`Exported ABI to ${join(webOutDir, "exitMarket.ts")}`);
