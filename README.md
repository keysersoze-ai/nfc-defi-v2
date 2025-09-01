# NFC DeFi Platform V2

Tap-to-pay crypto with physical NFC cards. Like Apple Pay but for DeFi.

## What This Actually Does

- **Physical NFC cards** that store encrypted wallet data
- **Tap to pay** at any integrated merchant 
- **Automatic cashback** based on tier (1-5%)
- **Staking rewards** with APY up to 15%
- **Daily spending limits** for security

## Quick Start

```bash
# Install everything
npm install
cd contracts && npm install
cd ../backend && npm install  
cd ../frontend && npm install

# Start local blockchain
cd contracts && npx hardhat node

# Deploy contracts (new terminal)
cd contracts && npx hardhat run scripts/deploy.js --network localhost

# TODO: Copy deployed addresses to backend/.env
# PAYMENT_TOKEN_ADDRESS=0x...
# NFC_VAULT_ADDRESS=0x...

# Start backend (new terminal)
cd backend && npm run dev

# Start frontend (new terminal)  
cd frontend && npm run dev
```

## Requirements

- Node.js 18+
- MongoDB running locally
- NFC Reader (ACR122U recommended) - optional for dev

## Project Structure

```
/contracts     - Solidity smart contracts
/backend       - Express/TypeScript API
/frontend      - Next.js 14 app
/tests         - Integration tests
```

## Smart Contracts

**NFCPaymentVault.sol**
- Card registration and management
- Payment processing with cashback
- Staking mechanism with tier-based APY
- Daily spending limits

**PaymentToken.sol**
- ERC20 token for payments (NFCP)

## Backend Setup

```bash
cd backend
cp .env.example .env
# Edit .env with your values

# TODO: Set up MongoDB replica set for production
# TODO: Configure actual NFC hardware reader
# TODO: Add payment processor webhooks
```

## Frontend Features

- Wallet connection (RainbowKit)
- NFC card management dashboard
- Real-time transaction updates (Socket.io)
- Payment history and analytics

## Hardware Setup

### NFC Reader Installation

```bash
# macOS
brew install pcsc-lite

# Ubuntu/Debian  
sudo apt-get install pcscd pcsc-tools

# Install Node.js bindings
npm install @pokusew/pcsclite
```

### Supported NFC Cards

- NTAG213/215/216 (recommended)
- Mifare Classic 1K/4K
- Mifare DESFire

## Testing

```bash
# Run contract tests
cd contracts && npx hardhat test

# Run with coverage
npx hardhat coverage

# Backend tests
cd backend && npm test
```

## Production Deployment

### TODO Before Mainnet:

1. **Security Audit** - Get contracts audited
2. **Bridge Setup** - Configure cross-chain bridge for tokens
3. **SSL Certificates** - Set up HTTPS with nginx
4. **Rate Limiting** - Configure DDoS protection
5. **Monitoring** - Set up Grafana/Prometheus
6. **Backup Strategy** - MongoDB replication
7. **Gas Optimization** - Use gas station API
8. **KYC/AML** - Integrate compliance provider

### Environment Variables

```env
# Blockchain
RPC_URL=https://eth-mainnet.g.alchemy.com/v2/YOUR_KEY
PRIVATE_KEY=your-deployer-private-key

# Contracts (after deployment)
PAYMENT_TOKEN_ADDRESS=0x...
NFC_VAULT_ADDRESS=0x...

# Database
MONGODB_URI=mongodb://localhost:27017/nfc-defi

# NFC
CARD_HASH_SALT=random-32-byte-string

# API Keys
ALCHEMY_API_KEY=...
ETHERSCAN_API_KEY=...
```

## Merchant Integration

```javascript
// Merchant payment endpoint
POST /api/payment/process
{
  "cardHash": "0x...",
  "amount": "100.00",
  "merchantId": "MERCHANT_001"
}
```

## Card Tiers

| Tier | Min Balance | APY | Cashback | Daily Limit |
|------|------------|-----|----------|-------------|
| Basic | $0 | 5% | 1% | $1,000 |
| Silver | $1,000 | 7.5% | 2% | $5,000 |
| Gold | $10,000 | 10% | 3% | $10,000 |
| Platinum | $50,000 | 12.5% | 4% | $50,000 |
| Diamond | $100,000 | 15% | 5% | Unlimited |

## Known Issues

- NFC reader disconnects on macOS sleep (restart pcscd)
- Gas estimation fails on polygon (use fixed gas)
- WebSocket reconnection needs improvement

## License

MIT