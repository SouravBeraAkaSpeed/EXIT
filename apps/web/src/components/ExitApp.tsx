"use client";

import {
  AlertTriangle,
  CheckCircle2,
  CircleDollarSign,
  ExternalLink,
  Hammer,
  Plus,
  RefreshCw,
  Search,
  Send,
  Upload,
  Vote,
  Wallet,
  X,
} from "lucide-react";
import { useAppKit } from "@reown/appkit/react";
import { useEffect, useMemo, useState, type ChangeEvent } from "react";
import {
  formatEther,
  parseEther,
  zeroAddress,
  type Address,
  type Hash,
  type Hex,
} from "viem";
import {
  useAccount,
  useBalance,
  usePublicClient,
  useReadContract,
  useReadContracts,
  useSwitchChain,
  useWriteContract,
} from "wagmi";
import { exitMarketAbi } from "@/contracts/exitMarket";
import { monadTestnet } from "@/lib/chains";
import { exitMarketContractAddress, hasExitMarketAddress } from "@/lib/contracts";

type Phase = "Building" | "Final Voting" | "Ready to Finalize" | "Completed" | "Failed";
type Tab = Phase;

type PoolRecord = {
  id: bigint;
  creator: Address;
  product: string;
  problem: string;
  replacement: string;
  requirements: string;
  category: string;
  metadataURI: string;
  metadataHash: Hex;
  createdAt: bigint;
  buildDeadline: bigint;
  votingDeadline: bigint;
  demo: boolean;
  totalCommitted: bigint;
  contributorCount: bigint;
  participatingWeight: bigint;
  submissionCount: bigint;
  finalized: boolean;
  succeeded: boolean;
  finalizedAt: bigint;
  winningSubmissionId: bigint;
};

type SubmissionRecord = {
  id: bigint;
  developer: Address;
  projectName: string;
  description: string;
  requirementCoverage: string;
  repository: string;
  liveDemo: string;
  video: string;
  screenshotsURI: string;
  metadataURI: string;
  metadataHash: Hex;
  createdAt: bigint;
  updatedAt: bigint;
  versionCount: bigint;
  exists: boolean;
};

type DeveloperRecord = {
  registered: boolean;
  metadataURI: string;
  metadataHash: Hex;
  registeredAt: bigint;
};

type VoteRecord = {
  hasVoted: boolean;
  choice: bigint;
};

type PreviewRecord = {
  status: number;
  winningSubmissionId: bigint;
  winningWeight: bigint;
  noneWeight: bigint;
  participatingWeight: bigint;
  totalCommitted: bigint;
  quorumMet: boolean;
  finalizable: boolean;
};

type TxState = {
  label: string;
  status: "idle" | "wallet" | "pending" | "confirmed" | "error";
  hash?: Hash;
  message?: string;
};

const phaseTabs: Tab[] = ["Building", "Final Voting", "Ready to Finalize", "Completed", "Failed"];
const categories = ["All", "SaaS", "AI", "Finance", "Developer Tools", "Consumer", "Marketplace", "Other"];
const inputClass =
  "focus-ring w-full rounded-[6px] border border-[#d8d8d8] bg-white px-3 py-2 text-sm text-black placeholder:text-[#777]";
const textareaClass = `${inputClass} min-h-28 resize-y`;
const primaryButton =
  "focus-ring inline-flex items-center justify-center gap-2 rounded-[6px] bg-[#e50914] px-4 py-2 text-sm font-semibold text-white hover:bg-[#b80710] disabled:hover:bg-[#e50914]";
const secondaryButton =
  "focus-ring inline-flex items-center justify-center gap-2 rounded-[6px] border border-black bg-white px-4 py-2 text-sm font-semibold text-black hover:bg-black hover:text-white";
const iconButton =
  "focus-ring inline-flex h-9 w-9 items-center justify-center rounded-[6px] border border-[#d8d8d8] bg-white text-black hover:border-black";

const emptyPool = {
  product: "",
  problem: "",
  replacement: "",
  requirements: "",
  category: "SaaS",
  initialCommitment: "",
};

const emptyDeveloper = {
  name: "",
  teamType: "Solo",
  profile: "",
};

const emptySubmission = {
  projectName: "",
  description: "",
  requirementCoverage: "",
  repository: "",
  liveDemo: "",
  video: "",
  screenshotsURI: "",
};

function asBigInt(value: unknown) {
  return typeof value === "bigint" ? value : BigInt(String(value ?? 0));
}

function normalizePool(raw: unknown, id: bigint): PoolRecord | null {
  if (!raw) return null;
  const value = raw as Record<string, unknown> & unknown[];
  return {
    id,
    creator: (value.creator ?? value[0]) as Address,
    product: String(value.product ?? value[1] ?? ""),
    problem: String(value.problem ?? value[2] ?? ""),
    replacement: String(value.replacement ?? value[3] ?? ""),
    requirements: String(value.requirements ?? value[4] ?? ""),
    category: String(value.category ?? value[5] ?? "Other"),
    metadataURI: String(value.metadataURI ?? value[6] ?? ""),
    metadataHash: (value.metadataHash ?? value[7] ?? zeroAddress) as Hex,
    createdAt: asBigInt(value.createdAt ?? value[8]),
    buildDeadline: asBigInt(value.buildDeadline ?? value[9]),
    votingDeadline: asBigInt(value.votingDeadline ?? value[10]),
    demo: Boolean(value.demo ?? value[11]),
    totalCommitted: asBigInt(value.totalCommitted ?? value[12]),
    contributorCount: asBigInt(value.contributorCount ?? value[13]),
    participatingWeight: asBigInt(value.participatingWeight ?? value[14]),
    submissionCount: asBigInt(value.submissionCount ?? value[15]),
    finalized: Boolean(value.finalized ?? value[16]),
    succeeded: Boolean(value.succeeded ?? value[17]),
    finalizedAt: asBigInt(value.finalizedAt ?? value[18]),
    winningSubmissionId: asBigInt(value.winningSubmissionId ?? value[19]),
  };
}

function normalizeSubmission(raw: unknown, id: bigint): SubmissionRecord | null {
  if (!raw) return null;
  const value = raw as Record<string, unknown> & unknown[];
  return {
    id,
    developer: (value.developer ?? value[0]) as Address,
    projectName: String(value.projectName ?? value[1] ?? ""),
    description: String(value.description ?? value[2] ?? ""),
    requirementCoverage: String(value.requirementCoverage ?? value[3] ?? ""),
    repository: String(value.repository ?? value[4] ?? ""),
    liveDemo: String(value.liveDemo ?? value[5] ?? ""),
    video: String(value.video ?? value[6] ?? ""),
    screenshotsURI: String(value.screenshotsURI ?? value[7] ?? ""),
    metadataURI: String(value.metadataURI ?? value[8] ?? ""),
    metadataHash: (value.metadataHash ?? value[9] ?? zeroAddress) as Hex,
    createdAt: asBigInt(value.createdAt ?? value[10]),
    updatedAt: asBigInt(value.updatedAt ?? value[11]),
    versionCount: asBigInt(value.versionCount ?? value[12]),
    exists: Boolean(value.exists ?? value[13]),
  };
}

function normalizeDeveloper(raw: unknown): DeveloperRecord {
  const value = (raw ?? {}) as Record<string, unknown> & unknown[];
  return {
    registered: Boolean(value.registered ?? value[0]),
    metadataURI: String(value.metadataURI ?? value[1] ?? ""),
    metadataHash: (value.metadataHash ?? value[2] ?? zeroAddress) as Hex,
    registeredAt: asBigInt(value.registeredAt ?? value[3]),
  };
}

function normalizeVote(raw: unknown): VoteRecord {
  const value = (raw ?? {}) as Record<string, unknown> & unknown[];
  return {
    hasVoted: Boolean(value.hasVoted ?? value[0]),
    choice: asBigInt(value.choice ?? value[1]),
  };
}

function normalizePreview(raw: unknown): PreviewRecord | null {
  if (!raw) return null;
  const value = raw as Record<string, unknown> & unknown[];
  return {
    status: Number(value.status ?? value[0] ?? 0),
    winningSubmissionId: asBigInt(value.winningSubmissionId ?? value[1]),
    winningWeight: asBigInt(value.winningWeight ?? value[2]),
    noneWeight: asBigInt(value.noneWeight ?? value[3]),
    participatingWeight: asBigInt(value.participatingWeight ?? value[4]),
    totalCommitted: asBigInt(value.totalCommitted ?? value[5]),
    quorumMet: Boolean(value.quorumMet ?? value[6]),
    finalizable: Boolean(value.finalizable ?? value[7]),
  };
}

function getPhase(pool: PoolRecord, nowSeconds: bigint): Phase {
  if (pool.finalized) return pool.succeeded ? "Completed" : "Failed";
  if (nowSeconds <= pool.buildDeadline) return "Building";
  if (nowSeconds <= pool.votingDeadline) return "Final Voting";
  return "Ready to Finalize";
}

function formatMon(value: bigint | undefined) {
  const formatted = Number(formatEther(value ?? 0n));
  return formatted.toLocaleString(undefined, { maximumFractionDigits: 4 });
}

function shortAddress(address?: string) {
  if (!address) return "";
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

function countdown(target: bigint, nowSeconds: bigint) {
  const remaining = Number(target > nowSeconds ? target - nowSeconds : 0n);
  const days = Math.floor(remaining / 86400);
  const hours = Math.floor((remaining % 86400) / 3600);
  const minutes = Math.floor((remaining % 3600) / 60);
  const seconds = remaining % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m ${seconds}s`;
  return `${seconds}s`;
}

function explorerTx(hash?: Hash) {
  return hash ? `${monadTestnet.blockExplorers.default.url}/tx/${hash}` : "";
}

function parseMonInput(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return 0n;
  return parseEther(trimmed);
}

function outcomeLabel(preview: PreviewRecord | null) {
  if (!preview) return "Waiting";
  if (preview.status === 4) return `Project ${preview.winningSubmissionId.toString()} leads`;
  if (preview.status === 1) return "No project submitted";
  if (preview.status === 2) return "Quorum not reached";
  if (preview.status === 3) return "None qualify leads";
  return "Pending";
}

async function pinMetadata(kind: string, name: string, content: Record<string, unknown>, image: File | null) {
  const formData = new FormData();
  formData.append("metadata", JSON.stringify({ kind, name, content }));
  if (image) formData.append("image", image);

  const response = await fetch("/api/pinata", { method: "POST", body: formData });
  const payload = (await response.json()) as { uri?: string; hash?: Hex; error?: string };
  if (!response.ok || !payload.uri || !payload.hash) {
    throw new Error(payload.error || "Metadata pinning failed");
  }
  return { uri: payload.uri, hash: payload.hash };
}

export function ExitApp() {
  const { open } = useAppKit();
  const { address, isConnected, chainId } = useAccount();
  const { switchChainAsync } = useSwitchChain();
  const publicClient = usePublicClient({ chainId: monadTestnet.id });
  const { writeContractAsync } = useWriteContract();
  const balance = useBalance({ address, chainId: monadTestnet.id, query: { enabled: Boolean(address) } });

  const [nowSeconds, setNowSeconds] = useState(() => BigInt(Math.floor(Date.now() / 1000)));
  const [activeTab, setActiveTab] = useState<Tab>("Building");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All");
  const [selectedPoolId, setSelectedPoolId] = useState<string>("");
  const [createOpen, setCreateOpen] = useState(false);
  const [createStep, setCreateStep] = useState(0);
  const [poolDraft, setPoolDraft] = useState(emptyPool);
  const [developerDraft, setDeveloperDraft] = useState(emptyDeveloper);
  const [submissionDraft, setSubmissionDraft] = useState(emptySubmission);
  const [poolImage, setPoolImage] = useState<File | null>(null);
  const [submissionImage, setSubmissionImage] = useState<File | null>(null);
  const [commitAmount, setCommitAmount] = useState("");
  const [txState, setTxState] = useState<TxState>({ label: "", status: "idle" });

  useEffect(() => {
    const timer = window.setInterval(() => setNowSeconds(BigInt(Math.floor(Date.now() / 1000))), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const contractReady = hasExitMarketAddress;

  const poolCountRead = useReadContract({
    address: exitMarketContractAddress,
    abi: exitMarketAbi,
    functionName: "poolCount",
    query: { enabled: contractReady, refetchInterval: 5000 },
  });

  const poolCount = Number(poolCountRead.data ?? 0n);
  const poolIds = useMemo(() => Array.from({ length: poolCount }, (_, index) => BigInt(index + 1)), [poolCount]);

  const poolReads = useReadContracts({
    contracts: poolIds.map((id) => ({
      address: exitMarketContractAddress,
      abi: exitMarketAbi,
      functionName: "getPool",
      args: [id],
    })),
    query: { enabled: contractReady && poolIds.length > 0, refetchInterval: 5000 },
  });

  const pools = useMemo(() => {
    return (poolReads.data ?? [])
      .map((entry, index) => (entry.status === "success" ? normalizePool(entry.result, BigInt(index + 1)) : null))
      .filter((pool): pool is PoolRecord => Boolean(pool))
      .sort((a, b) => Number(b.id - a.id));
  }, [poolReads.data]);

  const selectedPool = useMemo(() => {
    if (pools.length === 0) return null;
    return pools.find((pool) => pool.id.toString() === selectedPoolId) ?? pools[0];
  }, [pools, selectedPoolId]);

  const submissionIds = useMemo(() => {
    if (!selectedPool) return [];
    return Array.from({ length: Number(selectedPool.submissionCount) }, (_, index) => BigInt(index + 1));
  }, [selectedPool]);

  const submissionReads = useReadContracts({
    contracts: submissionIds.map((id) => ({
      address: exitMarketContractAddress,
      abi: exitMarketAbi,
      functionName: "getSubmission",
      args: [selectedPool?.id ?? 0n, id],
    })),
    query: { enabled: contractReady && Boolean(selectedPool) && submissionIds.length > 0, refetchInterval: 5000 },
  });

  const submissions = useMemo(() => {
    return (submissionReads.data ?? [])
      .map((entry, index) => (entry.status === "success" ? normalizeSubmission(entry.result, BigInt(index + 1)) : null))
      .filter((submission): submission is SubmissionRecord => Boolean(submission));
  }, [submissionReads.data]);

  const selectedPoolIdBigInt = selectedPool?.id ?? 0n;
  const accountAddress = address as Address | undefined;

  const contributionRead = useReadContract({
    address: exitMarketContractAddress,
    abi: exitMarketAbi,
    functionName: "getContribution",
    args: [selectedPoolIdBigInt, accountAddress ?? zeroAddress],
    query: { enabled: contractReady && Boolean(selectedPool) && Boolean(accountAddress), refetchInterval: 5000 },
  });

  const developerRead = useReadContract({
    address: exitMarketContractAddress,
    abi: exitMarketAbi,
    functionName: "getDeveloper",
    args: [selectedPoolIdBigInt, accountAddress ?? zeroAddress],
    query: { enabled: contractReady && Boolean(selectedPool) && Boolean(accountAddress), refetchInterval: 5000 },
  });

  const developerSubmissionRead = useReadContract({
    address: exitMarketContractAddress,
    abi: exitMarketAbi,
    functionName: "getDeveloperSubmissionId",
    args: [selectedPoolIdBigInt, accountAddress ?? zeroAddress],
    query: { enabled: contractReady && Boolean(selectedPool) && Boolean(accountAddress), refetchInterval: 5000 },
  });

  const voteRead = useReadContract({
    address: exitMarketContractAddress,
    abi: exitMarketAbi,
    functionName: "getVote",
    args: [selectedPoolIdBigInt, accountAddress ?? zeroAddress],
    query: { enabled: contractReady && Boolean(selectedPool) && Boolean(accountAddress), refetchInterval: 5000 },
  });

  const previewRead = useReadContract({
    address: exitMarketContractAddress,
    abi: exitMarketAbi,
    functionName: "previewOutcomeView",
    args: [selectedPoolIdBigInt],
    query: { enabled: contractReady && Boolean(selectedPool), refetchInterval: 5000 },
  });

  const contribution = (contributionRead.data ?? 0n) as bigint;
  const developer = normalizeDeveloper(developerRead.data);
  const developerSubmissionId = (developerSubmissionRead.data ?? 0n) as bigint;
  const voteRecord = normalizeVote(voteRead.data);
  const preview = normalizePreview(previewRead.data);

  const filteredPools = useMemo(() => {
    return pools.filter((pool) => {
      const phase = getPhase(pool, nowSeconds);
      const matchesTab = phase === activeTab;
      const matchesCategory = category === "All" || pool.category === category;
      const haystack = `${pool.product} ${pool.problem} ${pool.replacement} ${pool.category}`.toLowerCase();
      const matchesSearch = haystack.includes(search.toLowerCase().trim());
      return matchesTab && matchesCategory && matchesSearch;
    });
  }, [activeTab, category, nowSeconds, pools, search]);

  const selectedPhase = selectedPool ? getPhase(selectedPool, nowSeconds) : null;
  const canWrite = contractReady && isConnected && chainId === monadTestnet.id;
  const isContributor = contribution > 0n;
  const isDeveloper = developer.registered;
  const canVote = Boolean(
    selectedPool &&
      isContributor &&
      !isDeveloper &&
      selectedPhase !== "Completed" &&
      selectedPhase !== "Failed" &&
      nowSeconds <= selectedPool.votingDeadline,
  );
  const canCommit = Boolean(selectedPool && !isDeveloper && selectedPhase === "Building");
  const canDevelop = Boolean(selectedPool && !isContributor && selectedPhase === "Building");
  const canFinalize = Boolean(selectedPool && selectedPhase === "Ready to Finalize");
  const canRefund = Boolean(selectedPool && selectedPhase === "Failed" && isContributor);

  async function refreshReads() {
    await Promise.all([
      poolCountRead.refetch(),
      poolReads.refetch(),
      submissionReads.refetch(),
      contributionRead.refetch(),
      developerRead.refetch(),
      developerSubmissionRead.refetch(),
      voteRead.refetch(),
      previewRead.refetch(),
      balance.refetch(),
    ]);
  }

  async function ensureWriteReady() {
    if (!contractReady) throw new Error("Set NEXT_PUBLIC_EXIT_MARKET_ADDRESS after deploying ExitMarket.");
    if (!isConnected) {
      open();
      throw new Error("Connect a wallet first.");
    }
    if (chainId !== monadTestnet.id) {
      await switchChainAsync({ chainId: monadTestnet.id });
    }
    if (!publicClient) throw new Error("Monad Testnet client is not ready.");
  }

  async function runTransaction(label: string, action: () => Promise<Hash>) {
    try {
      await ensureWriteReady();
      setTxState({ label, status: "wallet", message: "Confirm in wallet" });
      const hash = await action();
      setTxState({ label, status: "pending", hash, message: "Waiting for Monad Testnet confirmation" });
      const receipt = await publicClient!.waitForTransactionReceipt({ hash });
      if (receipt.status !== "success") throw new Error("Transaction reverted");
      setTxState({ label, status: "confirmed", hash, message: "Confirmed" });
      await refreshReads();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Transaction failed";
      setTxState({ label, status: "error", message });
    }
  }

  function onPoolImage(event: ChangeEvent<HTMLInputElement>) {
    setPoolImage(event.target.files?.[0] ?? null);
  }

  function onSubmissionImage(event: ChangeEvent<HTMLInputElement>) {
    setSubmissionImage(event.target.files?.[0] ?? null);
  }

  async function handleCreatePool() {
    const label = "Create pool";
    try {
      await ensureWriteReady();
      setTxState({ label, status: "pending", message: "Pinning pool metadata" });
      const pinned = await pinMetadata(
        "exit.pool",
        poolDraft.product,
        {
          product: poolDraft.product,
          problem: poolDraft.problem,
          replacement: poolDraft.replacement,
          requirements: poolDraft.requirements,
          category: poolDraft.category,
          testnetOnly: true,
        },
        poolImage,
      );
      const value = parseMonInput(poolDraft.initialCommitment);
      await runTransaction(label, () =>
        writeContractAsync({
          address: exitMarketContractAddress,
          abi: exitMarketAbi,
          functionName: "createPool",
          args: [
            {
              product: poolDraft.product,
              problem: poolDraft.problem,
              replacement: poolDraft.replacement,
              requirements: poolDraft.requirements,
              category: poolDraft.category,
              metadataURI: pinned.uri,
              metadataHash: pinned.hash,
            },
          ],
          value,
        }),
      );
      setPoolDraft(emptyPool);
      setPoolImage(null);
      setCreateStep(0);
      setCreateOpen(false);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Pool creation failed";
      setTxState({ label, status: "error", message });
    }
  }

  async function handleCommit() {
    if (!selectedPool) return;
    await runTransaction("Commit MON", () =>
      writeContractAsync({
        address: exitMarketContractAddress,
        abi: exitMarketAbi,
        functionName: "commit",
        args: [selectedPool.id],
        value: parseMonInput(commitAmount),
      }),
    );
    setCommitAmount("");
  }

  async function handleJoinDeveloper() {
    if (!selectedPool || !accountAddress) return;
    const label = "Join as developer";
    try {
      await ensureWriteReady();
      setTxState({ label, status: "pending", message: "Pinning developer metadata" });
      const pinned = await pinMetadata(
        "exit.developer",
        developerDraft.name || shortAddress(accountAddress),
        {
          wallet: accountAddress,
          name: developerDraft.name,
          teamType: developerDraft.teamType,
          profile: developerDraft.profile,
        },
        null,
      );
      await runTransaction(label, () =>
        writeContractAsync({
          address: exitMarketContractAddress,
          abi: exitMarketAbi,
          functionName: "joinAsDeveloper",
          args: [selectedPool.id, pinned.uri, pinned.hash],
        }),
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : "Developer registration failed";
      setTxState({ label, status: "error", message });
    }
  }

  async function handleSubmitProject() {
    if (!selectedPool) return;
    const label = developerSubmissionId > 0n ? "Update submission" : "Submit project";
    try {
      await ensureWriteReady();
      setTxState({ label, status: "pending", message: "Pinning project metadata" });
      const pinned = await pinMetadata(
        "exit.submission",
        submissionDraft.projectName,
        {
          ...submissionDraft,
          poolId: selectedPool.id.toString(),
          developer: accountAddress,
        },
        submissionImage,
      );
      const input = {
        projectName: submissionDraft.projectName,
        description: submissionDraft.description,
        requirementCoverage: submissionDraft.requirementCoverage,
        repository: submissionDraft.repository,
        liveDemo: submissionDraft.liveDemo,
        video: submissionDraft.video,
        screenshotsURI: submissionDraft.screenshotsURI,
        metadataURI: pinned.uri,
        metadataHash: pinned.hash,
      };
      await runTransaction(label, () =>
        developerSubmissionId > 0n
          ? writeContractAsync({
              address: exitMarketContractAddress,
              abi: exitMarketAbi,
              functionName: "updateSubmission",
              args: [selectedPool.id, input],
            })
          : writeContractAsync({
              address: exitMarketContractAddress,
              abi: exitMarketAbi,
              functionName: "submitProject",
              args: [selectedPool.id, input],
            }),
      );
      setSubmissionImage(null);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Submission failed";
      setTxState({ label, status: "error", message });
    }
  }

  async function handleVote(choice: bigint) {
    if (!selectedPool) return;
    await runTransaction(choice === 0n ? "Vote None qualify" : `Vote project ${choice.toString()}`, () =>
      writeContractAsync({
        address: exitMarketContractAddress,
        abi: exitMarketAbi,
        functionName: "vote",
        args: [selectedPool.id, choice],
      }),
    );
  }

  async function handleFinalize() {
    if (!selectedPool) return;
    await runTransaction("Finalize pool", () =>
      writeContractAsync({
        address: exitMarketContractAddress,
        abi: exitMarketAbi,
        functionName: "finalize",
        args: [selectedPool.id],
      }),
    );
  }

  async function handleRefund() {
    if (!selectedPool) return;
    await runTransaction("Claim refund", () =>
      writeContractAsync({
        address: exitMarketContractAddress,
        abi: exitMarketAbi,
        functionName: "claimRefund",
        args: [selectedPool.id],
      }),
    );
  }

  return (
    <main className="min-h-screen bg-white text-black">
      <div className="sticky top-0 z-30 border-b border-black bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <div className="border border-black bg-black px-3 py-1 font-mono text-xl font-black tracking-normal text-white">
              EXIT
            </div>
            <div className="min-w-0 text-[10px] font-semibold uppercase tracking-normal text-[#e50914] sm:text-xs">
              Monad Testnet, test MON only
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button className={iconButton} onClick={() => refreshReads()} title="Refresh pools" type="button">
              <RefreshCw size={16} />
            </button>
            <button className={secondaryButton} onClick={() => open()} type="button">
              <Wallet size={16} />
              {isConnected && address ? shortAddress(address) : "Connect"}
            </button>
          </div>
        </div>
      </div>

      <section className="border-b border-black">
        <div className="mx-auto grid max-w-7xl gap-4 px-4 py-4 sm:gap-6 sm:px-6 sm:py-7 lg:grid-cols-[1fr_360px]">
          <div>
            <div className="mb-4 inline-flex rounded-[6px] border border-[#e50914] px-2 py-1 text-xs font-bold uppercase text-[#e50914]">
              Customer-funded exits
            </div>
            <h1 className="max-w-5xl text-3xl font-black leading-tight tracking-normal sm:text-5xl xl:text-6xl">
              An onchain market where customers collectively fund a competitor to a product they hate.
            </h1>
            <p className="mt-3 max-w-3xl text-base font-semibold text-[#333] sm:mt-4 sm:text-lg">
              Companies decide what gets built. EXIT lets customers decide.
            </p>
          </div>
          <div className="border border-black p-4">
            <div className="text-xs font-bold uppercase text-[#666]">Network</div>
            <div className="mt-2 flex items-center justify-between gap-3 border-b border-[#d8d8d8] pb-3">
              <span className="font-semibold">Monad Testnet</span>
              <span className="rounded-[6px] bg-[#111] px-2 py-1 text-xs font-bold text-white">
                MON has no real value
              </span>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
              <div>
                <div className="text-[#666]">Contract</div>
                <div className="font-mono text-xs">{contractReady ? shortAddress(exitMarketContractAddress) : "Not set"}</div>
              </div>
              <div>
                <div className="text-[#666]">Balance</div>
                <div className="font-mono text-xs">{balance.data ? `${formatMon(balance.data.value)} MON` : "-"}</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-5 sm:px-6">
        {!contractReady && (
          <div className="mb-4 flex items-start gap-3 border border-[#e50914] p-3 text-sm">
            <AlertTriangle className="mt-0.5 shrink-0 text-[#e50914]" size={18} />
            <div>
              <div className="font-bold">Contract address missing</div>
              <div className="text-[#555]">
                Deploy `ExitMarket`, export the ABI, then set `NEXT_PUBLIC_EXIT_MARKET_ADDRESS` for live reads and writes.
              </div>
            </div>
          </div>
        )}

        {txState.status !== "idle" && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border border-[#d8d8d8] p-3 text-sm">
            <div className="flex items-center gap-2">
              {txState.status === "confirmed" ? (
                <CheckCircle2 className="text-[#147d45]" size={18} />
              ) : (
                <CircleDollarSign className="text-[#e50914]" size={18} />
              )}
              <span className="font-semibold">{txState.label}</span>
              <span className="text-[#555]">{txState.message}</span>
            </div>
            {txState.hash && (
              <a
                className="inline-flex items-center gap-1 text-sm font-bold text-[#e50914]"
                href={explorerTx(txState.hash)}
                rel="noreferrer"
                target="_blank"
              >
                Explorer <ExternalLink size={14} />
              </a>
            )}
          </div>
        )}

        <div className="mb-4 flex flex-col-reverse gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-2">
            {phaseTabs.map((tab) => (
              <button
                className={`focus-ring rounded-[6px] border px-3 py-2 text-sm font-bold ${
                  activeTab === tab ? "border-black bg-black text-white" : "border-[#d8d8d8] bg-white text-black"
                }`}
                key={tab}
                onClick={() => setActiveTab(tab)}
                type="button"
              >
                {tab}
              </button>
            ))}
          </div>
          <button className={primaryButton} onClick={() => setCreateOpen((open) => !open)} type="button">
            {createOpen ? <X size={16} /> : <Plus size={16} />}
            Create Exit Pool
          </button>
        </div>

        {createOpen && (
          <section className="mb-5 border border-black p-4">
            <div className="mb-4 flex flex-wrap gap-2">
              {["Product", "Problem", "Replacement", "Criteria", "Commit"].map((step, index) => (
                <button
                  className={`focus-ring rounded-[6px] border px-3 py-1.5 text-xs font-bold ${
                    createStep === index ? "border-[#e50914] bg-[#e50914] text-white" : "border-[#d8d8d8] bg-white"
                  }`}
                  key={step}
                  onClick={() => setCreateStep(index)}
                  type="button"
                >
                  {step}
                </button>
              ))}
            </div>
            <div className="grid gap-4 lg:grid-cols-[1fr_280px]">
              <div className="space-y-3">
                {createStep === 0 && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="text-sm font-semibold">
                      Product/company to replace
                      <input
                        className={inputClass}
                        value={poolDraft.product}
                        onChange={(event) => setPoolDraft({ ...poolDraft, product: event.target.value })}
                      />
                    </label>
                    <label className="text-sm font-semibold">
                      Category
                      <select
                        className={inputClass}
                        value={poolDraft.category}
                        onChange={(event) => setPoolDraft({ ...poolDraft, category: event.target.value })}
                      >
                        {categories
                          .filter((item) => item !== "All")
                          .map((item) => (
                            <option key={item}>{item}</option>
                          ))}
                      </select>
                    </label>
                    <label className="text-sm font-semibold sm:col-span-2">
                      Optional image
                      <input className={inputClass} type="file" accept="image/*" onChange={onPoolImage} />
                    </label>
                  </div>
                )}
                {createStep === 1 && (
                  <label className="text-sm font-semibold">
                    Why users hate it
                    <textarea
                      className={textareaClass}
                      value={poolDraft.problem}
                      onChange={(event) => setPoolDraft({ ...poolDraft, problem: event.target.value })}
                    />
                  </label>
                )}
                {createStep === 2 && (
                  <label className="text-sm font-semibold">
                    Replacement users want
                    <textarea
                      className={textareaClass}
                      value={poolDraft.replacement}
                      onChange={(event) => setPoolDraft({ ...poolDraft, replacement: event.target.value })}
                    />
                  </label>
                )}
                {createStep === 3 && (
                  <label className="text-sm font-semibold">
                    Requirements and acceptance criteria
                    <textarea
                      className={textareaClass}
                      value={poolDraft.requirements}
                      onChange={(event) => setPoolDraft({ ...poolDraft, requirements: event.target.value })}
                    />
                  </label>
                )}
                {createStep === 4 && (
                  <label className="text-sm font-semibold">
                    Optional initial commitment in test MON
                    <input
                      className={inputClass}
                      inputMode="decimal"
                      value={poolDraft.initialCommitment}
                      onChange={(event) => setPoolDraft({ ...poolDraft, initialCommitment: event.target.value })}
                    />
                  </label>
                )}
              </div>
              <div className="flex flex-col justify-between gap-4 border border-[#d8d8d8] p-3">
                <div className="space-y-2 text-sm">
                  <div className="font-black">Replace {poolDraft.product || "..."}</div>
                  <div className="text-[#555]">{poolDraft.category}</div>
                  <div className="line-clamp-4 text-[#333]">{poolDraft.problem || "No problem statement yet."}</div>
                </div>
                <div className="flex gap-2">
                  <button
                    className={secondaryButton}
                    disabled={createStep === 0}
                    onClick={() => setCreateStep((step) => Math.max(0, step - 1))}
                    type="button"
                  >
                    Back
                  </button>
                  {createStep < 4 ? (
                    <button className={primaryButton} onClick={() => setCreateStep((step) => Math.min(4, step + 1))} type="button">
                      Next
                    </button>
                  ) : (
                    <button
                      className={primaryButton}
                      disabled={!canWrite || !poolDraft.product || !poolDraft.problem || !poolDraft.replacement}
                      onClick={handleCreatePool}
                      type="button"
                    >
                      <Upload size={16} /> Pin and Create
                    </button>
                  )}
                </div>
              </div>
            </div>
          </section>
        )}

        <div className="grid gap-5 lg:grid-cols-[420px_1fr]">
          <aside className="space-y-3">
            <div className="grid gap-2 sm:grid-cols-[1fr_160px]">
              <label className="relative block">
                <Search className="pointer-events-none absolute left-3 top-2.5 text-[#777]" size={16} />
                <input className={`${inputClass} pl-9`} placeholder="Search pools" value={search} onChange={(event) => setSearch(event.target.value)} />
              </label>
              <select className={inputClass} value={category} onChange={(event) => setCategory(event.target.value)}>
                {categories.map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </div>

            <div className="space-y-3">
              {poolCountRead.isLoading && <div className="border border-[#d8d8d8] p-4 text-sm text-[#555]">Loading pools...</div>}
              {poolCountRead.error && (
                <div className="border border-[#e50914] p-4 text-sm text-[#e50914]">RPC read failed: {poolCountRead.error.message}</div>
              )}
              {!poolCountRead.isLoading && filteredPools.length === 0 && (
                <div className="border border-[#d8d8d8] p-4 text-sm text-[#555]">No pools in this view.</div>
              )}
              {filteredPools.map((pool) => {
                const phase = getPhase(pool, nowSeconds);
                const target = phase === "Building" ? pool.buildDeadline : phase === "Final Voting" ? pool.votingDeadline : 0n;
                return (
                  <button
                    className={`focus-ring block w-full rounded-[6px] border p-4 text-left ${
                      selectedPool?.id === pool.id ? "border-black bg-[#f7f7f7]" : "border-[#d8d8d8] bg-white hover:border-black"
                    }`}
                    key={pool.id.toString()}
                    onClick={() => setSelectedPoolId(pool.id.toString())}
                    type="button"
                  >
                    <div className="mb-2 flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="break-words text-lg font-black">Replace {pool.product}</div>
                        <div className="mt-1 text-xs font-bold uppercase text-[#e50914]">{pool.demo ? "Demo pool" : pool.category}</div>
                      </div>
                      <div className="shrink-0 rounded-[6px] border border-black px-2 py-1 text-xs font-bold">#{pool.id.toString()}</div>
                    </div>
                    <p className="line-clamp-2 text-sm text-[#333]">{pool.problem}</p>
                    <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
                      <div>
                        <div className="font-mono font-bold">{formatMon(pool.totalCommitted)}</div>
                        <div className="text-[#666]">MON</div>
                      </div>
                      <div>
                        <div className="font-mono font-bold">{pool.contributorCount.toString()}</div>
                        <div className="text-[#666]">Backers</div>
                      </div>
                      <div>
                        <div className="font-mono font-bold">{pool.submissionCount.toString()}</div>
                        <div className="text-[#666]">Projects</div>
                      </div>
                    </div>
                    <div className="mt-3 flex items-center justify-between border-t border-[#dedede] pt-3 text-xs font-bold">
                      <span>{phase}</span>
                      <span>{target > 0n ? countdown(target, nowSeconds) : "-"}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>

          <section className="min-w-0 border border-black p-4">
            {!selectedPool ? (
              <div className="flex min-h-[360px] items-center justify-center text-sm text-[#555]">Select or create an EXIT pool.</div>
            ) : (
              <div className="space-y-5">
                <div className="flex flex-col gap-3 border-b border-[#d8d8d8] pb-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <div className="mb-2 flex flex-wrap items-center gap-2">
                      <span className="rounded-[6px] bg-black px-2 py-1 text-xs font-bold text-white">{selectedPhase}</span>
                      {selectedPool.demo && (
                        <span className="rounded-[6px] border border-[#e50914] px-2 py-1 text-xs font-bold text-[#e50914]">Onchain demo</span>
                      )}
                    </div>
                    <h2 className="break-words text-3xl font-black">Replace {selectedPool.product}</h2>
                    <div className="mt-2 text-sm text-[#555]">Created by {shortAddress(selectedPool.creator)}</div>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-right text-sm">
                    <div>
                      <div className="font-mono text-lg font-black">{formatMon(selectedPool.totalCommitted)}</div>
                      <div className="text-[#666]">MON</div>
                    </div>
                    <div>
                      <div className="font-mono text-lg font-black">{selectedPool.contributorCount.toString()}</div>
                      <div className="text-[#666]">Backers</div>
                    </div>
                    <div>
                      <div className="font-mono text-lg font-black">{selectedPool.submissionCount.toString()}</div>
                      <div className="text-[#666]">Projects</div>
                    </div>
                  </div>
                </div>

                <div className="grid gap-4 xl:grid-cols-[1fr_320px]">
                  <div className="space-y-4">
                    <section>
                      <h3 className="mb-2 text-sm font-black uppercase">Problem</h3>
                      <p className="whitespace-pre-wrap break-words text-sm leading-6 text-[#222]">{selectedPool.problem}</p>
                    </section>
                    <section>
                      <h3 className="mb-2 text-sm font-black uppercase">Replacement</h3>
                      <p className="whitespace-pre-wrap break-words text-sm leading-6 text-[#222]">{selectedPool.replacement}</p>
                    </section>
                    <section>
                      <h3 className="mb-2 text-sm font-black uppercase">Acceptance Criteria</h3>
                      <p className="whitespace-pre-wrap break-words text-sm leading-6 text-[#222]">{selectedPool.requirements}</p>
                    </section>
                  </div>

                  <aside className="space-y-3 border border-[#d8d8d8] p-3">
                    <div className="grid grid-cols-2 gap-3 text-sm">
                      <div>
                        <div className="text-[#666]">Build deadline</div>
                        <div className="font-mono text-xs">{new Date(Number(selectedPool.buildDeadline) * 1000).toLocaleString()}</div>
                      </div>
                      <div>
                        <div className="text-[#666]">Vote deadline</div>
                        <div className="font-mono text-xs">{new Date(Number(selectedPool.votingDeadline) * 1000).toLocaleString()}</div>
                      </div>
                    </div>
                    <div className="border-t border-[#d8d8d8] pt-3 text-sm">
                      <div className="flex justify-between">
                        <span>Your committed MON</span>
                        <span className="font-mono font-bold">{formatMon(contribution)}</span>
                      </div>
                      <div className="mt-2 flex justify-between">
                        <span>Your vote</span>
                        <span className="font-mono font-bold">
                          {voteRecord.hasVoted ? (voteRecord.choice === 0n ? "None" : `#${voteRecord.choice.toString()}`) : "-"}
                        </span>
                      </div>
                      <div className="mt-2 flex justify-between">
                        <span>Developer role</span>
                        <span className="font-mono font-bold">{isDeveloper ? "Registered" : "-"}</span>
                      </div>
                    </div>
                    {canCommit && (
                      <div className="border-t border-[#d8d8d8] pt-3">
                        <label className="text-sm font-semibold">
                          Commit or top up test MON
                          <input className={inputClass} inputMode="decimal" value={commitAmount} onChange={(event) => setCommitAmount(event.target.value)} />
                        </label>
                        <button className={`${primaryButton} mt-2 w-full`} disabled={!canWrite || !commitAmount} onClick={handleCommit} type="button">
                          <CircleDollarSign size={16} /> Commit
                        </button>
                      </div>
                    )}
                    {canFinalize && (
                      <button className={`${primaryButton} w-full`} disabled={!canWrite} onClick={handleFinalize} type="button">
                        <CheckCircle2 size={16} /> Finalize
                      </button>
                    )}
                    {canRefund && (
                      <button className={`${primaryButton} w-full`} disabled={!canWrite} onClick={handleRefund} type="button">
                        <CircleDollarSign size={16} /> Claim Refund
                      </button>
                    )}
                  </aside>
                </div>

                <section className="border-t border-[#d8d8d8] pt-4">
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <h3 className="text-sm font-black uppercase">Outcome</h3>
                    <div className="text-xs font-bold uppercase text-[#666]">Quorum {preview?.quorumMet ? "met" : "open"}</div>
                  </div>
                  {selectedPhase === "Building" || selectedPhase === "Final Voting" ? (
                    <div className="border border-[#d8d8d8] p-3 text-sm text-[#555]">Result hidden until final voting closes.</div>
                  ) : (
                    <div className="border border-black p-3 text-sm">
                      <div className="font-black">
                        {selectedPool.finalized ? (selectedPool.succeeded ? "Winner paid" : "Refund state") : outcomeLabel(preview)}
                      </div>
                      <div className="mt-1 text-[#555]">
                        Participation {formatMon(preview?.participatingWeight)} / {formatMon(preview?.totalCommitted)} MON
                      </div>
                    </div>
                  )}
                </section>

                <section className="border-t border-[#d8d8d8] pt-4">
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <h3 className="text-sm font-black uppercase">Developer Lane</h3>
                    <Hammer size={18} />
                  </div>
                  {!isDeveloper ? (
                    <div className="grid gap-3 border border-[#d8d8d8] p-3 sm:grid-cols-3">
                      <input
                        className={inputClass}
                        placeholder="Name or team"
                        value={developerDraft.name}
                        onChange={(event) => setDeveloperDraft({ ...developerDraft, name: event.target.value })}
                      />
                      <select
                        className={inputClass}
                        value={developerDraft.teamType}
                        onChange={(event) => setDeveloperDraft({ ...developerDraft, teamType: event.target.value })}
                      >
                        <option>Solo</option>
                        <option>Team representative</option>
                      </select>
                      <input
                        className={inputClass}
                        placeholder="Profile link"
                        value={developerDraft.profile}
                        onChange={(event) => setDeveloperDraft({ ...developerDraft, profile: event.target.value })}
                      />
                      <button
                        className={`${secondaryButton} sm:col-span-3`}
                        disabled={!canWrite || !canDevelop || !developerDraft.name}
                        onClick={handleJoinDeveloper}
                        type="button"
                      >
                        <Hammer size={16} /> Join as Developer
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-3 border border-[#d8d8d8] p-3">
                      <div className="grid gap-3 sm:grid-cols-2">
                        <input
                          className={inputClass}
                          placeholder="Project name"
                          value={submissionDraft.projectName}
                          onChange={(event) => setSubmissionDraft({ ...submissionDraft, projectName: event.target.value })}
                        />
                        <input
                          className={inputClass}
                          placeholder="Repository"
                          value={submissionDraft.repository}
                          onChange={(event) => setSubmissionDraft({ ...submissionDraft, repository: event.target.value })}
                        />
                        <input
                          className={inputClass}
                          placeholder="Live demo"
                          value={submissionDraft.liveDemo}
                          onChange={(event) => setSubmissionDraft({ ...submissionDraft, liveDemo: event.target.value })}
                        />
                        <input
                          className={inputClass}
                          placeholder="Video"
                          value={submissionDraft.video}
                          onChange={(event) => setSubmissionDraft({ ...submissionDraft, video: event.target.value })}
                        />
                        <input
                          className={inputClass}
                          placeholder="Screenshots URI"
                          value={submissionDraft.screenshotsURI}
                          onChange={(event) => setSubmissionDraft({ ...submissionDraft, screenshotsURI: event.target.value })}
                        />
                        <input className={inputClass} type="file" accept="image/*" onChange={onSubmissionImage} />
                      </div>
                      <textarea
                        className={textareaClass}
                        placeholder="Project description"
                        value={submissionDraft.description}
                        onChange={(event) => setSubmissionDraft({ ...submissionDraft, description: event.target.value })}
                      />
                      <textarea
                        className={textareaClass}
                        placeholder="Requirement coverage"
                        value={submissionDraft.requirementCoverage}
                        onChange={(event) => setSubmissionDraft({ ...submissionDraft, requirementCoverage: event.target.value })}
                      />
                      <button
                        className={primaryButton}
                        disabled={!canWrite || selectedPhase !== "Building" || !submissionDraft.projectName}
                        onClick={handleSubmitProject}
                        type="button"
                      >
                        <Send size={16} /> {developerSubmissionId > 0n ? "Publish Update" : "Submit Project"}
                      </button>
                    </div>
                  )}
                </section>

                <section className="border-t border-[#d8d8d8] pt-4">
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <h3 className="text-sm font-black uppercase">Submissions</h3>
                    <Vote size={18} />
                  </div>
                  <div className="space-y-3">
                    {submissions.length === 0 && <div className="border border-[#d8d8d8] p-3 text-sm text-[#555]">No project submitted yet.</div>}
                    {submissions.map((submission) => (
                      <article className="rounded-[6px] border border-[#d8d8d8] p-3" key={submission.id.toString()}>
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                          <div className="min-w-0">
                            <div className="text-lg font-black">
                              #{submission.id.toString()} {submission.projectName}
                            </div>
                            <div className="mt-1 text-xs text-[#666]">
                              Developer {shortAddress(submission.developer)} | Versions {submission.versionCount.toString()}
                            </div>
                          </div>
                          <button className={secondaryButton} disabled={!canWrite || !canVote} onClick={() => handleVote(submission.id)} type="button">
                            <Vote size={16} /> Vote
                          </button>
                        </div>
                        <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6 text-[#222]">{submission.description}</p>
                        <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-[#555]">{submission.requirementCoverage}</p>
                        <div className="mt-3 flex flex-wrap gap-3 text-xs font-bold text-[#e50914]">
                          {submission.repository && (
                            <a href={submission.repository} rel="noreferrer" target="_blank">
                              Repository
                            </a>
                          )}
                          {submission.liveDemo && (
                            <a href={submission.liveDemo} rel="noreferrer" target="_blank">
                              Live demo
                            </a>
                          )}
                          {submission.video && (
                            <a href={submission.video} rel="noreferrer" target="_blank">
                              Video
                            </a>
                          )}
                        </div>
                      </article>
                    ))}
                    <button className={`${secondaryButton} w-full`} disabled={!canWrite || !canVote} onClick={() => handleVote(0n)} type="button">
                      <X size={16} /> Vote None Qualify
                    </button>
                  </div>
                </section>
              </div>
            )}
          </section>
        </div>
      </section>
    </main>
  );
}
