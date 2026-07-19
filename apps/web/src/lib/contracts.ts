import { zeroAddress, isAddress, type Address } from "viem";
import { exitMarketAddress } from "@/contracts/exitMarket";

const envAddress = process.env.NEXT_PUBLIC_EXIT_MARKET_ADDRESS;
const exportedAddress = exitMarketAddress;
const selectedAddress = envAddress && isAddress(envAddress) ? envAddress : exportedAddress;

export const exitMarketContractAddress = selectedAddress as Address;
export const hasExitMarketAddress = isAddress(selectedAddress) && selectedAddress !== zeroAddress;