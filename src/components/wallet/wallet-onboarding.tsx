"use client";

import { useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useAccount, useConnect, useDisconnect, useSignMessage, useSwitchChain, WagmiProvider } from "wagmi";
import { Check, CheckCircle2, LoaderCircle, ShieldCheck, Wallet, Wifi, WifiOff } from "lucide-react";
import { WALLET_CHAIN_ID, walletConfig } from "@/lib/wallet/config";

const CHAIN_NAME = "BNB Smart Chain Testnet";
const LIME = "#C5F467";
const CHARCOAL = "#171914";
const OLIVE = "#858D56";
const IVORY = "#F0EEE5";
const SOFT_WHITE = "#F8F7F0";

const ACCESS_ERROR =
  "MetaMask access has not been granted. Please connect your wallet and approve the account request.";

type ProviderErrorNode = {
  code?: unknown;
  name?: unknown;
  cause?: unknown;
  data?: { originalError?: { code?: unknown } };
};
type WalletConnector = NonNullable<ReturnType<typeof useAccount>["connector"]>;
type Eip1193Provider = {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
};

async function readError(response: Response) {
  try {
    const body = (await response.json()) as { error?: { message?: string } };
    return body.error?.message || "Something went wrong. Please try again.";
  } catch {
    return "Something went wrong. Please try again.";
  }
}

function errorChain(error: unknown) {
  const chain: ProviderErrorNode[] = [];
  let current: unknown = error;
  for (let depth = 0; depth < 6 && current && typeof current === "object"; depth += 1) {
    chain.push(current as ProviderErrorNode);
    current = (current as ProviderErrorNode).cause;
  }
  return chain;
}

function extractErrorCode(error: unknown) {
  for (const item of errorChain(error)) {
    if (typeof item.code === "number") return item.code;
    if (typeof item.data?.originalError?.code === "number") return item.data.originalError.code;
  }
  return undefined;
}

function isUnauthorizedError(error: unknown) {
  if (extractErrorCode(error) === 4100) return true;
  return errorChain(error).some(
    (item) =>
      item.name === "ConnectorAccountNotFoundError" ||
      item.name === "ConnectorNotConnectedError",
  );
}

function friendlyError(error: unknown, fallback: string) {
  if (isUnauthorizedError(error)) return ACCESS_ERROR;
  const code = extractErrorCode(error);
  if (code === 4001) return "Request rejected in MetaMask. Nothing was verified.";
  if (code === -32002) return "MetaMask already has a pending request. Open the extension and continue.";
  if (code === 4902) return "BNB Smart Chain Testnet couldn't be added automatically. Add it in MetaMask and try again.";
  return fallback;
}

function permissionAllowsAddress(permissions: unknown, address: string): boolean | null {
  if (!Array.isArray(permissions)) return null;
  const accountPermission = permissions.find(
    (item) =>
      typeof item === "object" &&
      item !== null &&
      (item as { parentCapability?: unknown }).parentCapability === "eth_accounts",
  ) as { caveats?: unknown } | undefined;
  if (!accountPermission) return false;

  const caveats = Array.isArray(accountPermission.caveats) ? accountPermission.caveats : [];
  for (const caveat of caveats) {
    if (typeof caveat !== "object" || caveat === null) continue;
    const value = (caveat as { value?: unknown }).value;
    if (
      Array.isArray(value) &&
      value.some(
        (entry) => typeof entry === "string" && entry.toLowerCase() === address.toLowerCase(),
      )
    ) {
      return true;
    }
  }
  return null;
}

async function hasAccountPermission(connector: WalletConnector, address: string) {
  try {
    const provider = (await connector.getProvider()) as Eip1193Provider | undefined;
    if (!provider || typeof provider.request !== "function") return false;

    try {
      const permissions = await provider.request({ method: "wallet_getPermissions" });
      const allowed = permissionAllowsAddress(permissions, address);
      if (allowed === false) return false;
      if (allowed === true) return true;
    } catch {
      // Fall back to eth_accounts for providers that don't implement wallet_getPermissions.
    }

    const accounts = await provider.request({ method: "eth_accounts" });
    return (
      Array.isArray(accounts) &&
      accounts.some(
        (account) => typeof account === "string" && account.toLowerCase() === address.toLowerCase(),
      )
    );
  } catch {
    return false;
  }
}

function shorten(address: string) {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

const subscribeNoop = () => () => {};

function WalletOnboardingInner({ name }: { name: string }) {
  const router = useRouter();
  const mounted = useSyncExternalStore(subscribeNoop, () => true, () => false);
  const [busy, setBusy] = useState<"" | "connect" | "switch" | "sign">("");
  const [verified, setVerified] = useState(false);

  const { address, isConnected, chainId, connector, status } = useAccount();
  const { connectAsync, connectors } = useConnect();
  const { disconnect, disconnectAsync } = useDisconnect();
  const { switchChainAsync } = useSwitchChain();
  const { signMessageAsync } = useSignMessage();

  const viewKey = `${address ?? ""}:${chainId ?? ""}`;
  const [errorContext, setErrorContext] = useState(viewKey);
  const [errorState, setErrorState] = useState<{ message: string; code?: number }>({
    message: "",
  });
  if (errorContext !== viewKey) {
    setErrorContext(viewKey);
    setErrorState({ message: "" });
  }
  const error = errorState.message;
  const accessDenied = errorState.code === 4100;
  const walletConnected = isConnected && !accessDenied;
  function setError(message: string, code?: number) {
    setErrorState({ message, code });
  }

  const hasMetaMask =
    mounted &&
    Boolean((window as unknown as { ethereum?: { isMetaMask?: boolean } }).ethereum?.isMetaMask);
  const correctChain = chainId === WALLET_CHAIN_ID;

  async function requestWalletAccess() {
    setError("");
    setBusy("connect");
    try {
      const nextConnector = connectors.find((item) => item.id === "metaMask") ?? connectors[0];
      if (!nextConnector) {
        setError("MetaMask connector is unavailable. Refresh and try again.");
        return;
      }
      // Retry must clear wagmi's stale "connected" state before requesting fresh permission.
      if (isConnected) {
        try {
          await disconnectAsync();
        } catch {
          // The injected connector still clears local state and can request permissions again.
        }
      }
      // The injected connector requests eth_accounts permission and calls eth_requestAccounts.
      await connectAsync({ connector: nextConnector });
    } catch (cause) {
      setError(
        friendlyError(cause, "Couldn't connect MetaMask. Unlock it and try again."),
        isUnauthorizedError(cause) ? 4100 : undefined,
      );
    } finally {
      setBusy("");
    }
  }

  async function switchNetwork() {
    setError("");
    setBusy("switch");
    try {
      await switchChainAsync({ chainId: WALLET_CHAIN_ID });
    } catch (cause) {
      setError(friendlyError(cause, `Couldn't switch to ${CHAIN_NAME}. Switch it manually in MetaMask.`));
    } finally {
      setBusy("");
    }
  }

  async function verifyWallet() {
    if (!address || !connector || status !== "connected") {
      setError(ACCESS_ERROR, 4100);
      return;
    }
    if (chainId !== WALLET_CHAIN_ID) {
      setError(`Switch MetaMask to ${CHAIN_NAME} before verifying.`);
      return;
    }

    setError("");
    setBusy("sign");
    try {
      if (!(await hasAccountPermission(connector, address))) {
        setError(ACCESS_ERROR, 4100);
        return;
      }

      const nonceResponse = await fetch("/api/wallet/nonce", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ address, chainId: WALLET_CHAIN_ID }),
      });
      if (!nonceResponse.ok) {
        setError(await readError(nonceResponse));
        return;
      }
      const challenge = (await nonceResponse.json()) as { nonce: string; message: string };
      const signature = await signMessageAsync({
        message: challenge.message,
        account: address,
        connector,
      });
      const verifyResponse = await fetch("/api/wallet/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          address,
          chainId: WALLET_CHAIN_ID,
          nonce: challenge.nonce,
          signature,
        }),
      });
      if (!verifyResponse.ok) {
        setError(await readError(verifyResponse));
        return;
      }
      setVerified(true);
      window.setTimeout(() => {
        router.replace("/welcome");
        router.refresh();
      }, 700);
    } catch (cause) {
      setError(
        friendlyError(cause, "Couldn't complete wallet verification. Check MetaMask and try again."),
        isUnauthorizedError(cause) ? 4100 : undefined,
      );
    } finally {
      setBusy("");
    }
  }

  if (!mounted) {
    return <main className="min-h-screen" style={{ backgroundColor: IVORY }} aria-busy="true" />;
  }

  const signBusy = busy === "sign";
  const connectBusy = busy === "connect";
  const switchBusy = busy === "switch";

  return (
    <main
      className="min-h-screen font-sans"
      style={{
        backgroundColor: IVORY,
        color: CHARCOAL,
        backgroundImage:
          "linear-gradient(rgba(23,25,20,0.035) 1px, transparent 1px), linear-gradient(90deg, rgba(23,25,20,0.035) 1px, transparent 1px)",
        backgroundSize: "72px 72px",
      }}
    >
      <div className="mx-auto flex min-h-screen w-full max-w-[1180px] flex-col px-6 py-6 sm:px-10 sm:py-8">
        <header className="flex items-center justify-between border-b border-[#171914]/15 pb-5">
          <span className="flex items-center gap-2.5 text-sm font-bold uppercase tracking-[0.22em]">
            <span
              className="flex size-8 items-center justify-center rounded-full text-[11px] font-bold"
              style={{ backgroundColor: CHARCOAL, color: LIME }}
            >
              PX
            </span>
            PAYNIX
          </span>
          <span className="text-[11px] font-semibold uppercase tracking-[0.2em]" style={{ color: OLIVE }}>
            Onboarding · 01 / 02
          </span>
        </header>

        <div className="grid flex-1 gap-10 py-10 sm:py-14 lg:grid-cols-[1.05fr_0.95fr] lg:items-center lg:gap-16">
          <section>
            <p
              className="mb-5 inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.22em]"
              style={{ color: OLIVE }}
            >
              <span className="inline-block size-1.5 rounded-full" style={{ backgroundColor: OLIVE }} />
              Wallet verification
            </p>
            <h1 className="max-w-[13ch] font-serif text-[clamp(2.75rem,6vw,5rem)] leading-[0.98] tracking-[-0.03em]">
              Prove the wallet is yours.
            </h1>
            <p className="mt-6 max-w-[46ch] text-[15px] leading-7 text-[#171914]/70">
              Connect MetaMask on BNB Smart Chain Testnet and sign a one-time message. This is an
              off-chain signature — no transaction, no gas, and never your private keys or seed phrase.
            </p>
            <div className="mt-9 flex items-center gap-3 text-sm">
              <span
                className="flex size-8 items-center justify-center rounded-full border border-[#171914]/15 font-serif text-sm italic"
                style={{ backgroundColor: SOFT_WHITE }}
              >
                {name.slice(0, 1).toUpperCase()}
              </span>
              <span className="text-[#171914]/70">
                Signed in as <span className="font-semibold text-[#171914]">{name}</span>
              </span>
            </div>
          </section>

          <section
            className="rounded-[22px] border border-[#171914]/12 p-6 shadow-[0_28px_80px_rgba(23,25,20,0.10)] sm:p-8"
            style={{ backgroundColor: SOFT_WHITE }}
            aria-live="polite"
          >
            <div className="flex items-center justify-between gap-3 border-b border-[#171914]/12 pb-5">
              <h2 className="font-serif text-2xl tracking-[-0.02em]">Connect your wallet</h2>
              <Wallet className="size-5" style={{ color: OLIVE }} aria-hidden="true" />
            </div>

            <ol className="mt-6 space-y-4">
              <StepRow index="01" label="Wallet" active={walletConnected} complete={walletConnected}>
                {walletConnected && address ? (
                  <span className="font-mono text-sm">{shorten(address)}</span>
                ) : isConnected ? (
                  <span className="text-sm text-[#b4532a]">Wallet access not granted</span>
                ) : (
                  <span className="text-sm text-[#171914]/55">MetaMask not connected</span>
                )}
              </StepRow>
              <StepRow
                index="02"
                label="Network"
                active={isConnected && correctChain}
                complete={isConnected && correctChain}
              >
                {isConnected ? (
                  <span className="flex items-center gap-1.5 text-sm">
                    {correctChain ? (
                      <Wifi className="size-3.5" aria-hidden="true" />
                    ) : (
                      <WifiOff className="size-3.5 text-[#b4532a]" aria-hidden="true" />
                    )}
                    {correctChain ? CHAIN_NAME : `Wrong network${chainId ? ` (${chainId})` : ""}`}
                  </span>
                ) : (
                  <span className="text-sm text-[#171914]/55">Requires chain ID {WALLET_CHAIN_ID}</span>
                )}
              </StepRow>
              <StepRow index="03" label="Signature" active={verified} complete={verified}>
                <span className="text-sm text-[#171914]/55">
                  {verified ? "Ownership verified" : "One-time message, no gas"}
                </span>
              </StepRow>
            </ol>

            {error && (
              <p
                role="alert"
                className="mt-5 rounded-xl border border-[#b4532a]/25 bg-[#b4532a]/8 px-4 py-3 text-sm leading-6 text-[#8f3d1d]"
              >
                {error}
              </p>
            )}

            <div className="mt-7">
              {verified ? (
                <div
                  className="flex items-center gap-3 rounded-xl px-4 py-3.5 text-sm font-semibold"
                  style={{ backgroundColor: LIME, color: CHARCOAL }}
                >
                  <CheckCircle2 className="size-5" aria-hidden="true" />
                  Wallet verified. Moving you to the next step…
                </div>
              ) : connectBusy ? (
                <button
                  type="button"
                  disabled
                  className="flex h-12 w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171914] focus-visible:ring-offset-2"
                  style={{ backgroundColor: CHARCOAL, color: LIME }}
                >
                  <LoaderCircle className="size-4 motion-safe:animate-spin" aria-hidden="true" />
                  Waiting for MetaMask…
                </button>
              ) : !hasMetaMask ? (
                <div className="space-y-3">
                  <p className="text-sm leading-6 text-[#171914]/70">
                    MetaMask isn&apos;t detected in this browser. Install the extension, then refresh
                    this page.
                  </p>
                  <a
                    href="https://metamask.io/download/"
                    target="_blank"
                    rel="noreferrer"
                    className="flex h-12 w-full items-center justify-center rounded-xl text-sm font-semibold transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171914] focus-visible:ring-offset-2"
                    style={{ backgroundColor: CHARCOAL, color: LIME }}
                  >
                    Get MetaMask
                  </a>
                </div>
              ) : accessDenied ? (
                <button
                  type="button"
                  onClick={requestWalletAccess}
                  className="flex h-12 w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171914] focus-visible:ring-offset-2"
                  style={{ backgroundColor: CHARCOAL, color: LIME }}
                >
                  Retry Connection
                </button>
              ) : !isConnected ? (
                <button
                  type="button"
                  onClick={requestWalletAccess}
                  className="flex h-12 w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171914] focus-visible:ring-offset-2"
                  style={{ backgroundColor: CHARCOAL, color: LIME }}
                >
                  Connect MetaMask
                </button>
              ) : !correctChain ? (
                <button
                  type="button"
                  onClick={switchNetwork}
                  disabled={switchBusy}
                  className="flex h-12 w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171914] focus-visible:ring-offset-2"
                  style={{ backgroundColor: CHARCOAL, color: LIME }}
                >
                  {switchBusy ? (
                    <>
                      <LoaderCircle className="size-4 motion-safe:animate-spin" aria-hidden="true" />
                      Switching network…
                    </>
                  ) : (
                    <>Switch to {CHAIN_NAME}</>
                  )}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={verifyWallet}
                  disabled={signBusy}
                  className="flex h-12 w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171914] focus-visible:ring-offset-2"
                  style={{ backgroundColor: CHARCOAL, color: LIME }}
                >
                  {signBusy ? (
                    <>
                      <LoaderCircle className="size-4 motion-safe:animate-spin" aria-hidden="true" />
                      Waiting for signature…
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="size-4" aria-hidden="true" />
                      Sign &amp; verify wallet
                    </>
                  )}
                </button>
              )}

              {isConnected && !verified && (
                <button
                  type="button"
                  onClick={() => disconnect()}
                  disabled={signBusy || connectBusy}
                  className="mx-auto mt-3 block rounded px-2 py-1.5 text-xs font-medium underline decoration-[#171914]/25 underline-offset-4 hover:text-[#171914] disabled:opacity-50"
                  style={{ color: OLIVE }}
                >
                  Disconnect wallet
                </button>
              )}
            </div>

            <p className="mt-5 text-[11px] leading-5 text-[#171914]/50">
              PAYNIX stores only your public address and a verified timestamp. It never asks for a
              seed phrase or private key.
            </p>
          </section>
        </div>
      </div>
    </main>
  );
}

function StepRow({
  index,
  label,
  active,
  complete,
  children,
}: {
  index: string;
  label: string;
  active: boolean;
  complete: boolean;
  children: React.ReactNode;
}) {
  return (
    <li className="flex items-center gap-3.5 rounded-xl border border-[#171914]/10 px-3.5 py-3">
      <span
        className="flex size-7 shrink-0 items-center justify-center rounded-full text-[10px] font-bold"
        style={{
          backgroundColor: complete ? LIME : active ? CHARCOAL : "#E7E4DA",
          color: complete ? CHARCOAL : active ? LIME : "#6f6d63",
        }}
      >
        {complete ? <Check className="size-3.5" aria-hidden="true" /> : index}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[10px] font-bold uppercase tracking-[0.18em]" style={{ color: OLIVE }}>
          {label}
        </span>
        {children}
      </span>
    </li>
  );
}

export function WalletOnboarding({ name }: { name: string }) {
  const [queryClient] = useState(() => new QueryClient());
  return (
    <WagmiProvider config={walletConfig}>
      <QueryClientProvider client={queryClient}>
        <WalletOnboardingInner name={name} />
      </QueryClientProvider>
    </WagmiProvider>
  );
}
