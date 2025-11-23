# ALA Router - Autonomous Liquidity Agent Decision Router

<div align="center">

**Dynamic Parameter Aggregation for Uniswap V4 Hooks**

[![ETHGlobal](https://img.shields.io/badge/ETHGlobal-Hackathon-blue)](https://ethglobal.com/)
[![Uniswap V4](https://img.shields.io/badge/Uniswap-V4-ff007a)](https://github.com/Uniswap/v4-core)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

</div>

---

## 📋 Table of Contents

- [Overview](#overview)
- [Architecture](#architecture)
- [Features](#features)
- [Installation](#installation)
- [Quick Start](#quick-start)
- [API Endpoints](#api-endpoints)
- [Parameters](#parameters)
- [Aggregation Methods](#aggregation-methods)
- [Hook Integration](#hook-integration)
- [Limitations & Future Work](#limitations--future-work)
- [Contributing](#contributing)

---

## 🎯 Overview

**ALA Router** is a backend service that aggregates decisions from multiple AI models to optimize liquidity provision on Uniswap V4. It implements the routing and aggregation layer for the **Autonomous Liquidity Agents (ALA)** protocol.

### What it does:

1. **Receives** parameter decisions from multiple AI/ML models
2. **Validates** that parameters are within safe ranges
3. **Aggregates** decisions using stake-weighted voting
4. **Signs** parameter updates with EIP-191
5. **Executes** on-chain updates to the Uniswap V4 Hook

### Key Concepts:

- **Multi-Model Governance**: Multiple AI models compete and collaborate to optimize pool parameters
- **Stake-Weighted Voting**: Models with more stake have more influence
- **Dynamic Fee Optimization**: Automatically adjust fees based on market conditions
- **Rehypothecation Management**: Balance capital between pool liquidity and yield farming

---

## 🏗️ Architecture

```
┌─────────────────────────────────────────────────────────────────────┐
│                          AI/ML Models Layer                         │
│  ┌──────────┐    ┌──────────┐    ┌──────────┐    ┌──────────┐    │
│  │  LSTM    │    │Transformer│   │   GBM    │    │ Ensemble │    │
│  │Volatility│    │  Price   │    │  Volume  │    │  Model   │    │
│  └────┬─────┘    └────┬─────┘    └────┬─────┘    └────┬─────┘    │
└───────┼──────────────┼───────────────┼───────────────┼────────────┘
        │              │               │               │
        │ API Call     │ API Call      │ API Call      │ API Call
        │ (+ API Key)  │ (+ API Key)   │ (+ API Key)   │ (+ API Key)
        │              │               │               │
        └──────────────┴───────────────┴───────────────┘
                              │
        ┌─────────────────────▼──────────────────────────────┐
        │              ALA Router (This Repo)                │
        │  ┌──────────────────────────────────────────────┐ │
        │  │  POST /api/ala/submit-decision               │ │
        │  │  - Auth: API Key validation                  │ │
        │  │  - Validator: Range checks                   │ │
        │  │  - Database: Store decision                  │ │
        │  └────────────────────┬─────────────────────────┘ │
        │                       │                            │
        │  ┌────────────────────▼─────────────────────────┐ │
        │  │  Aggregator (MVP)                            │ │
        │  │  - Fetch recent decisions                    │ │
        │  │  - Stake-weighted average                    │ │
        │  │  - Consensus calculation                     │ │
        │  │  - Outlier detection                         │ │
        │  └────────────────────┬─────────────────────────┘ │
        │                       │                            │
        │  ┌────────────────────▼─────────────────────────┐ │
        │  │  Hook Updater                                │ │
        │  │  - Encode parameters                         │ │
        │  │  - Sign with EIP-191                         │ │
        │  │  - Package hookData                          │ │
        │  └────────────────────┬─────────────────────────┘ │
        └───────────────────────┼──────────────────────────┘
                                │
                                │ updateParameters(poolId, hookData)
                                │
        ┌───────────────────────▼──────────────────────────┐
        │           Uniswap V4 - ALADynamicFeeHook         │
        │  ┌───────────────────────────────────────────┐   │
        │  │  beforeSwap()                             │   │
        │  │  - Verify signature                       │   │
        │  │  - Apply dynamic fee (newFee)             │   │
        │  │  - Check rebalance (targetBuffer bounds)  │   │
        │  └───────────────────────────────────────────┘   │
        │  ┌───────────────────────────────────────────┐   │
        │  │  afterSwap()                              │   │
        │  │  - Collect protocol fees                  │   │
        │  │  - Distribute to platform & data scientist│   │
        │  │  - VIP discount (ALA token holders)       │   │
        │  └───────────────────────────────────────────┘   │
        │  ┌───────────────────────────────────────────┐   │
        │  │  _checkRebalance()                        │   │
        │  │  - If buffer < lowerBound: withdraw vault │   │
        │  │  - If buffer > upperBound: deposit vault  │   │
        │  └───────────────────────────────────────────┘   │
        └──────────────────────────────────────────────────┘
                                │
                                ├──────► ERC4626 Vaults (Aave, Compound, etc.)
                                └──────► Pool Liquidity
```

---

## ✨ Features

### Core Functionality

- ✅ **Multi-Model Aggregation**: Combine decisions from multiple AI models
- ✅ **Stake-Weighted Voting**: Models with higher stake have more influence
- ✅ **Parameter Validation**: Ensure all parameters are within safe ranges
- ✅ **Rate Limiting**: Prevent spam and manipulation
- ✅ **API Key Authentication**: Secure access control
- ✅ **SQLite Database**: Local storage for models and decisions
- ✅ **EIP-191 Signatures**: Cryptographically signed parameter updates
- ✅ **Gas Estimation**: Estimate costs before executing transactions

### Aggregation Methods (MVP)

Current implementation includes three aggregation strategies:

1. **Stake-Weighted** (Recommended): `Σ(param_i × stake_i) / Σ(stake_i)`
2. **Median**: Robust to outliers
3. **Weighted Average**: Simple average across all models

> **Note**: This is an **MVP implementation**. Future versions will include more sophisticated aggregation methods such as:
> - Time-weighted exponential moving averages
> - Reputation-based weighting
> - Kalman filtering for noisy signals
> - Multi-armed bandit strategies

### Security Features

- 🔐 API Key authentication per model
- 🔐 Stake-based access control
- 🔐 Rate limiting (configurable)
- 🔐 Parameter range validation
- 🔐 Cross-parameter constraint checking
- 🔐 Cryptographic signature verification on-chain

---

## 📦 Installation

### Prerequisites

- Node.js >= 16.x
- npm or yarn
- Private key for signing transactions

### Install Dependencies

```bash
npm install
```

Dependencies:
- `express` - Web server
- `ethers` - Ethereum interactions
- `sqlite3` - Local database
- `dotenv` - Environment variables
- `cors` - CORS support
- `axios` - HTTP client (for testing)

---

## 🚀 Quick Start

### 1. Configure Environment

```bash
cp .env.example .env
```

Edit `.env` and set your private key:

```env
TRUSTED_SIGNER_PRIVATE_KEY=0xYOUR_PRIVATE_KEY_HERE
```

### 2. Start Server

```bash
npm start
```

Server will start on `http://localhost:3000`

### 3. Register Test Models

```bash
node setup-test-models.js
```

This creates 4 test models with API keys. **Save the API keys!**

### 4. Submit a Test Decision

```bash
node test-decision.js YOUR_API_KEY_HERE
```

### 5. Check Current State

```bash
curl http://localhost:3000/api/ala/current-state
```

---

## 📡 API Endpoints

### Model Management

#### `POST /api/ala/register-model`

Register a new AI model.

```bash
curl -X POST http://localhost:3000/api/ala/register-model \
  -H "Content-Type: application/json" \
  -d '{
    "modelId": "my_lstm_v1",
    "name": "LSTM Volatility Predictor",
    "stakeAmount": 1000
  }'
```

**Response:**
```json
{
  "success": true,
  "model": {
    "modelId": "my_lstm_v1",
    "apiKey": "a1b2c3d4e5f6...",
    "name": "LSTM Volatility Predictor",
    "stakeAmount": 1000
  }
}
```

#### `GET /api/ala/models`

List all registered models.

---

### Decision Submission

#### `POST /api/ala/submit-decision`

Submit a decision from an AI model.

**Headers:**
- `X-API-Key`: Your model's API key
- `Content-Type`: application/json

**Body:**
```json
{
  "newFee": 0.003,
  "targetBuffer": 15,
  "lowerBound": 10,
  "upperBound": 20
}
```

**Response:**
```json
{
  "success": true,
  "decisionId": 123,
  "model": {
    "id": "my_lstm_v1",
    "name": "LSTM Volatility Predictor",
    "stake": 1000
  },
  "sanitized": {
    "newFee": 0.003,
    "targetBuffer": 15,
    "lowerBound": 10,
    "upperBound": 20
  },
  "riskScore": 0.15,
  "warnings": [],
  "aggregation": { ... }
}
```

---

### State Queries

#### `GET /api/ala/current-state`

Get current aggregated parameters.

```bash
curl http://localhost:3000/api/ala/current-state
```

**Response:**
```json
{
  "success": true,
  "offChain": {
    "newFee": 0.003,
    "targetBuffer": 15,
    "lowerBound": 10,
    "upperBound": 20,
    "last_updated": 1700000000,
    "update_count": 42
  },
  "onChain": { ... }
}
```

#### `GET /api/ala/recent-decisions?minutes=5`

Get recent decisions from all models.

#### `GET /api/ala/get-signed-params?poolId=0x...`

Get signed hookData ready for on-chain execution.

---

### Aggregation

#### `POST /api/ala/trigger-aggregation`

Manually trigger aggregation (useful when `AUTO_UPDATE=false`).

```bash
curl -X POST http://localhost:3000/api/ala/trigger-aggregation
```

---

### Gas Estimation

#### `GET /api/ala/estimate-gas?poolId=0x...`

Estimate gas cost for updating hook parameters.

---

## 🎛️ Parameters

The router aggregates **4 parameters** that match the Solidity struct in `ALADynamicFeeHook.sol`:

```solidity
struct FeeData {
    uint24 newFee;          // Dynamic fee in pips
    uint8 targetBuffer;     // Target % in hook (vs vault)
    uint8 lowerBound;       // Lower rebalance trigger
    uint8 upperBound;       // Upper rebalance trigger
    uint256 deadline;       // Expiration timestamp
    bytes signature;        // ECDSA signature
}
```

### Parameter Descriptions

#### 1. `newFee` (Dynamic Fee)

- **Type**: Decimal (JavaScript) → uint24 pips (Solidity)
- **Conversion**: `pips = fee × 1,000,000`
- **Range**: 0.0001 - 0.05 (0.01% - 5%)
- **Default**: 0.003 (0.3%)

**Example:**
```json
{ "newFee": 0.005 }  // 0.5% fee → 5000 pips
```

#### 2. `targetBuffer` (Target Buffer %)

- **Type**: Integer (0-100)
- **Range**: 5 - 95
- **Default**: 15 (15% in hook, 85% in vault)

Percentage of total capital that should remain in the hook for swaps. The rest is deposited into ERC4626 vaults for yield.

#### 3. `lowerBound` (Lower Rebalance Trigger)

- **Type**: Integer (0-100)
- **Range**: 0 - 50
- **Default**: 5

If current buffer falls below this percentage, capital is withdrawn from vault.

#### 4. `upperBound` (Upper Rebalance Trigger)

- **Type**: Integer (0-100)
- **Range**: 10 - 100
- **Default**: 25

If current buffer exceeds this percentage, excess capital is deposited to vault.

### Constraints

The validator enforces:
- `lowerBound < targetBuffer < upperBound`
- Minimum range: `upperBound - lowerBound >= 5`

### Example Decision

```json
{
  "newFee": 0.004,
  "targetBuffer": 18,
  "lowerBound": 12,
  "upperBound": 24
}
```

**Interpretation:**
- Fee: 0.4%
- Keep 18% in hook, 82% farming
- Rebalance if buffer < 12% or > 24%

---

## 🔄 Aggregation Methods

### Stake-Weighted (Recommended)

Models with higher stake have proportionally more influence:

```
param_final = Σ(param_i × stake_i) / Σ(stake_i)
```

**Example:**
- Model A: `newFee=0.003`, `stake=$1000`
- Model B: `newFee=0.005`, `stake=$3000`
- **Result**: `newFee = (0.003×1000 + 0.005×3000) / 4000 = 0.0045`

### Median

Takes the middle value (robust to outliers):

```
param_final = median(param_1, param_2, ..., param_N)
```

### Weighted Average

Simple average across all models (equal weight):

```
param_final = Σ(param_i) / N
```

### Consensus Metrics

The aggregator also calculates:
- **Consensus Score** (0-1): How much models agree
- **Outlier Detection**: Models with extreme values
- **Variance**: Spread of decisions

---

## 🔗 Hook Integration

### How the Router Connects to the Hook

The router communicates with the Uniswap V4 hook via **signed messages**:

1. **Router**: Aggregates parameters → Creates `hookData` → Signs with EIP-191
2. **Swapper/Frontend**: Includes `hookData` in swap transaction
3. **Hook**: Verifies signature on-chain → Applies parameters

### Message Signing (EIP-191)

```javascript
const messageHash = keccak256(abi.encodePacked(
    poolId,        // bytes32
    newFee,        // uint24
    targetBuffer,  // uint8
    lowerBound,    // uint8
    upperBound,    // uint8
    deadline,      // uint256
    chainId        // uint256
));

const ethSignedHash = keccak256(abi.encodePacked(
    "\x19Ethereum Signed Message:\n32",
    messageHash
));

const signature = sign(ethSignedHash, privateKey);
```

The hook verifies:
```solidity
if (ethSignedMessageHash.recover(signature) != TRUSTED_SIGNER) {
    revert InvalidSignature();
}
```

### Configuration

To enable on-chain updates, set in `.env`:

```env
HOOK_ADDRESS=0xYOUR_HOOK_ADDRESS
POOL_ID=0xYOUR_POOL_ID
RPC_URL=https://sepolia.base.org
AUTO_UPDATE=true
```

---

## ⚠️ Limitations & Future Work

### Current Limitations

This is an **MVP (Minimum Viable Product)** built during a hackathon. Known limitations:

#### 1. **Delta Parameter Not Implemented**

The theoretical ALA framework defines a `delta` parameter to modify the effective execution price:

```
P_effective = P_market × (1 + fee) / delta
```

Where:
- `delta < 1`: Capture spread (worse price for user)
- `delta = 1`: Standard price
- `delta > 1`: Subsidize (better price for user)

**Current Status**: ❌ Not implemented in the hook

**Why Not**:
- **Time Constraint**: Hackathon deadline
- **Complexity**: Slippage calculations are non-trivial
- **Gas Efficiency**: Computing delta adjustments on-chain is expensive
- **Revert Risk**: If you send more delta than the pool can provide, transaction reverts

**Ideal Future Implementation**:

The backend should send a **fixed USDC commission amount**, and the hook calculates:

```solidity
int128 normalDelta = calculateSwapOutput(params);
int128 commission = convertUSDCToTokens(fixedCommissionUSDC);
int128 finalDelta = normalDelta - commission;

// Safety check
if (finalDelta < 0 || finalDelta > poolLiquidity) {
    revert InsufficientLiquidity();
}

return (this.afterSwap.selector, finalDelta);
```

This approach:
- ✅ Avoids complex percentage calculations
- ✅ Prevents reverts (can check pool liquidity first)
- ✅ More predictable for users
- ✅ Easier to reason about

Currently, the hook only modifies pricing via `newFee`, which is applied by the PoolManager before the swap calculation.

#### 2. **Basic Aggregation Methods**

Current aggregator is functional but simple. Future improvements:

- [ ] Time-weighted moving averages (TWMA)
- [ ] Exponential smoothing
- [ ] Reputation-based weighting (past performance)
- [ ] Multi-armed bandit for exploration/exploitation
- [ ] Bayesian aggregation
- [ ] Model ensemble meta-learning

#### 3. **No Slashing Mechanism**

Models can submit bad decisions without penalty (beyond loss of influence). Future work:

- [ ] Slashing for consistently bad predictions
- [ ] Dynamic stake adjustment based on performance
- [ ] Reputation decay over time

#### 4. **Limited Security Audits**

This is hackathon code. Before production:

- [ ] Professional security audit
- [ ] Formal verification of critical paths
- [ ] Extensive testing (unit, integration, fuzzing)
- [ ] Bug bounty program

#### 5. **Centralized Signer**

Currently one trusted signer. Future:

- [ ] Multi-sig DAO control
- [ ] Decentralized oracle network
- [ ] Threshold signatures

---

## 🛠️ Configuration

### Environment Variables

```env
# Required
TRUSTED_SIGNER_PRIVATE_KEY=0x...

# Optional - Server
PORT=3000
DATABASE_PATH=./ala_models.db

# Optional - Security
MIN_STAKE_REQUIRED=0
MAX_SUBMISSIONS_PER_MINUTE=10
MIN_TIME_BETWEEN_SUBMISSIONS=1000

# Optional - Aggregation
AUTO_UPDATE=true
AGGREGATION_INTERVAL=5000
AGGREGATION_METHOD=stake_weighted
MIN_MODELS=1
TIME_WINDOW=60

# Optional - Validation Ranges
MIN_FEE=0.0001
MAX_FEE=0.05
MIN_TARGET_BUFFER=5
MAX_TARGET_BUFFER=95
MIN_LOWER_BOUND=0
MAX_LOWER_BOUND=50
MIN_UPPER_BOUND=10
MAX_UPPER_BOUND=100

# Optional - Blockchain
RPC_URL=https://sepolia.base.org
HOOK_ADDRESS=0x...
POOL_ID=0x...
```

---

## 📁 Project Structure

```
backend/
├── server.js                  # Express server & main entry
├── router.js                  # Route handlers & orchestration
├── database.js                # SQLite database management
├── validator.js               # Parameter validation
├── aggregator.js              # Decision aggregation logic
├── hookUpdater.js             # On-chain hook updates
├── setup-test-models.js       # Script to create test models
├── test-decision.js           # Script to test decision submission
├── package.json               # Dependencies
├── .env.example               # Environment template
├── .gitignore                 # Git ignore rules
└── README.md                  # This file
```

---

## 🧪 Testing

### Unit Testing (Manual)

1. **Register Models**:
```bash
node setup-test-models.js
```

2. **Submit Decisions**:
```bash
# Model 1
node test-decision.js API_KEY_1

# Model 2
node test-decision.js API_KEY_2

# Model 3
node test-decision.js API_KEY_3
```

3. **Check Aggregation**:
```bash
curl http://localhost:3000/api/ala/current-state
```

4. **Trigger Manual Aggregation**:
```bash
curl -X POST http://localhost:3000/api/ala/trigger-aggregation
```

### Simulate Multiple Models

Run in separate terminals:

```bash
# Terminal 1 - LSTM Model
while true; do node test-decision.js KEY_1; sleep 10; done

# Terminal 2 - Transformer Model
while true; do node test-decision.js KEY_2; sleep 10; done

# Terminal 3 - GBM Model
while true; do node test-decision.js KEY_3; sleep 10; done
```

The router will automatically aggregate every `AGGREGATION_INTERVAL` ms.

---

## 🐛 Troubleshooting

### Issue: "Invalid API key"

**Solution**: Make sure you copied the full API key from `setup-test-models.js`. Keys are 64 hex characters.

### Issue: "Insufficient stake"

**Solution**: Either:
- Reduce `MIN_STAKE_REQUIRED` in `.env`
- Increase the model's stake when registering

### Issue: "Rate limit exceeded"

**Solution**: Wait between submissions or adjust:
```env
MIN_TIME_BETWEEN_SUBMISSIONS=500  # Reduce to 500ms
```

### Issue: Hook update fails

**Possible causes:**
- `HOOK_ADDRESS` not set
- Private key has no ETH for gas
- Hook contract not deployed
- Signature verification fails

**Debug:**
```bash
curl "http://localhost:3000/api/ala/estimate-gas?poolId=0x..."
```

### Issue: Database corruption

**Solution:**
```bash
rm ala_models.db
node setup-test-models.js
```

---

## 🤝 Contributing

This project was built during ETHGlobal hackathon. Contributions are welcome!

### Areas for Improvement

1. **Aggregation**: More sophisticated methods (see [Limitations](#limitations--future-work))
2. **Delta Implementation**: Complete the price modification feature
3. **Testing**: Unit tests, integration tests, fuzzing
4. **Security**: Audit, formal verification
5. **Performance**: Optimize database queries, caching
6. **Monitoring**: Metrics, logging, alerts
7. **Documentation**: More examples, tutorials

### How to Contribute

1. Fork the repository
2. Create a feature branch: `git checkout -b feature/my-feature`
3. Commit changes: `git commit -am 'Add feature'`
4. Push to branch: `git push origin feature/my-feature`
5. Open a Pull Request

---

## 📄 License

MIT License - see [LICENSE](LICENSE) file for details.

---

## 🙏 Acknowledgments

- **ETHGlobal** for hosting the hackathon
- **Uniswap Labs** for Uniswap V4 and Hooks
- **OpenZeppelin** for security utilities
- The **DeFi community** for inspiration

---

## 📞 Contact

For questions, issues, or collaboration:

- GitHub Issues: [Open an issue](https://github.com/your-repo/issues)
- ETHGlobal: [Project Page](#)

---

## 🔮 Roadmap

### Phase 1: MVP ✅ (Current)
- [x] Basic aggregation
- [x] Stake-weighted voting
- [x] API authentication
- [x] Hook integration
- [x] Fee control (`newFee`)
- [x] Rebalancing control (`targetBuffer`, bounds)

### Phase 2: Enhanced Aggregation
- [ ] Time-weighted moving averages
- [ ] Reputation-based weighting
- [ ] Model performance tracking
- [ ] Advanced outlier detection
- [ ] Bayesian aggregation

### Phase 3: Delta Implementation
- [ ] Fixed USDC commission approach
- [ ] Pool liquidity checks
- [ ] Slippage protection
- [ ] Delta parameter in hook
- [ ] Routing probability modeling

### Phase 4: Decentralization
- [ ] Multi-sig governance
- [ ] On-chain model registry
- [ ] Slashing for bad actors
- [ ] Token-based voting
- [ ] Decentralized oracle integration

### Phase 5: Production
- [ ] Professional security audit
- [ ] Formal verification
- [ ] Comprehensive testing suite
- [ ] Monitoring & alerting
- [ ] Bug bounty program

---

<div align="center">

**Built with ❤️ for ETHGlobal Hackathon**

Bringing Autonomous Intelligence to DeFi Liquidity 🚀

</div>
