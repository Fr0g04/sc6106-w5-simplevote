const root = document.getElementById("simple-vote");
const { contractAddress, chainId: configuredChainId } = root.dataset;
const voteYesBtn = document.getElementById("vote-yes");
const voteNoBtn = document.getElementById("vote-no");
const viewResultsBtn = document.getElementById("view-results");
const yesCountEl = document.getElementById("yes-count");
const noCountEl = document.getElementById("no-count");
const voteStatusEl = document.getElementById("vote-status");
const chainId = Number(configuredChainId);
const targetChainHex = "0x" + chainId.toString(16);

const voteABI = [
    { type: "function", name: "voteYes", inputs: [], outputs: [], stateMutability: "nonpayable" },
    { type: "function", name: "voteNo", inputs: [], outputs: [], stateMutability: "nonpayable" },
    {
        type: "function", name: "result", inputs: [], stateMutability: "view",
        outputs: [{ name: "", type: "uint256" }, { name: "", type: "uint256" }],
    },
];

function setBusy(busy) {
    voteYesBtn.disabled = busy;
    voteNoBtn.disabled = busy;
    viewResultsBtn.disabled = busy;
}

async function ensureSepoliaNetwork(provider, web3) {
    const currentChainId = await web3.eth.getChainId();
    if (currentChainId === chainId) {
        return;
    }
    voteStatusEl.textContent = "Switching MetaMask to Sepolia test network...";
    try {
        await provider.request({
            method: "wallet_switchEthereumChain",
            params: [{ chainId: targetChainHex }],
        });
    } catch (switchError) {
        if (switchError && (switchError.code === 4902 || switchError.code === -32603)) {
            await provider.request({
                method: "wallet_addEthereumChain",
                params: [
                    {
                        chainId: targetChainHex,
                        chainName: "Sepolia Testnet",
                        nativeCurrency: { name: "SepoliaETH", symbol: "ETH", decimals: 18 },
                        rpcUrls: ["https://ethereum-sepolia-rpc.publicnode.com"],
                        blockExplorerUrls: ["https://sepolia.etherscan.io"],
                    },
                ],
            });
        } else {
            throw switchError;
        }
    }
}

function initVoting(provider) {
    const web3 = new Web3(provider);
    const contract = new web3.eth.Contract(voteABI, contractAddress);

    async function verifyNetworkAndContract() {
        await ensureSepoliaNetwork(provider, web3);
        const currentChainId = await web3.eth.getChainId();
        if (currentChainId !== chainId) {
            throw new Error(`Please switch MetaMask to Sepolia (chain ID ${chainId}).`);
        }
        const bytecode = await web3.eth.getCode(contractAddress);
        if (!bytecode || bytecode === "0x") {
            throw new Error("No contract bytecode found at the configured address on Sepolia.");
        }
    }

    async function refreshResults() {
        const votes = await contract.methods.result().call();
        noCountEl.textContent = votes[0];
        yesCountEl.textContent = votes[1];
    }

    async function submitVote(methodName) {
        setBusy(true);
        voteStatusEl.textContent = "Connecting wallet & checking Sepolia network...";
        let txHash;
        try {
            await verifyNetworkAndContract();
            const [account] = await web3.eth.requestAccounts();
            if (!account) {
                throw new Error("Please select an account in MetaMask.");
            }
            voteStatusEl.textContent = "Confirm the transaction in MetaMask...";
            const method = contract.methods[methodName]();
            const gas = await method.estimateGas({ from: account });
            await method
                .send({ from: account, chainId, gas })
                .once("transactionHash", (hash) => {
                    txHash = hash;
                    voteStatusEl.textContent = `Transaction submitted (${hash.slice(0, 10)}...). Waiting for confirmation...`;
                });
            await refreshResults();
            voteStatusEl.textContent = "Vote confirmed on-chain and totals updated.";
        } catch (error) {
            if (txHash) {
                voteStatusEl.textContent = `Transaction ${txHash} failed or timed out. Please check MetaMask.`;
            } else if (error && error.code === 4001) {
                voteStatusEl.textContent = "MetaMask request was cancelled.";
            } else {
                voteStatusEl.textContent = error.message || "Transaction error.";
            }
        } finally {
            setBusy(false);
        }
    }

    voteYesBtn.addEventListener("click", () => submitVote("voteYes"));
    voteNoBtn.addEventListener("click", () => submitVote("voteNo"));
    viewResultsBtn.addEventListener("click", async () => {
        setBusy(true);
        voteStatusEl.textContent = "Checking Sepolia network & loading vote totals...";
        try {
            await verifyNetworkAndContract();
            await refreshResults();
            voteStatusEl.textContent = "Vote totals updated from Sepolia.";
        } catch (error) {
            voteStatusEl.textContent = error.message || "Failed to load results.";
        } finally {
            setBusy(false);
        }
    });

    setBusy(false);
    voteStatusEl.textContent = "Wallet detected. Click Vote Yes, Vote No, or View Results (auto-switches to Sepolia).";
}

const ethereumProvider = window.ethereum || Web3.givenProvider;

if (!contractAddress) {
    voteStatusEl.textContent = "Contract address is not configured.";
} else if (typeof Web3 === "undefined") {
    voteStatusEl.textContent = "Web3 library failed to load. Please refresh the page.";
} else if (!Web3.utils.isAddress(contractAddress) || !Number.isSafeInteger(chainId) || chainId <= 0) {
    voteStatusEl.textContent = "Invalid contract address or chain ID configuration.";
} else if (!ethereumProvider) {
    voteStatusEl.textContent = "MetaMask / Ethereum wallet not detected in this browser.";
} else {
    initVoting(ethereumProvider);
}
