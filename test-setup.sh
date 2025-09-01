#!/bin/bash

echo "Setting up NFC DeFi Platform..."

# Install root dependencies
echo "Installing root dependencies..."
npm install

# Install contract dependencies
echo "Installing contract dependencies..."
cd contracts
npm install

# Run contract tests
echo "Running contract tests..."
npx hardhat test

# Start local blockchain
echo "Starting local blockchain..."
npx hardhat node &
HARDHAT_PID=$!
sleep 5

# Deploy contracts
echo "Deploying contracts..."
npx hardhat run scripts/deploy.js --network localhost

echo ""
echo "Setup complete!"
echo "Hardhat node PID: $HARDHAT_PID"
echo ""
echo "Next steps:"
echo "1. Copy contract addresses from above to backend/.env"
echo "2. Start backend: cd backend && npm install && npm run dev"
echo "3. Start frontend: cd frontend && npm install && npm run dev"
echo ""
echo "To stop hardhat: kill $HARDHAT_PID"