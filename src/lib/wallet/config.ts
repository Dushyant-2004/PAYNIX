import { createConfig, http } from "wagmi";
import { bscTestnet } from "wagmi/chains";
import { injected } from "wagmi/connectors";

export const WALLET_CHAIN_ID = bscTestnet.id;

export const walletConfig = createConfig({
  chains: [bscTestnet],
  connectors: [injected({ target: "metaMask" })],
  transports: {
    [bscTestnet.id]: http(),
  },
  ssr: true,
});
