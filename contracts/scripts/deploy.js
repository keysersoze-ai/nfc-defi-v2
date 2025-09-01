const hre = require("hardhat");

async function main() {
  console.log("Deploying NFC DeFi V2...");
  
  const [deployer] = await hre.ethers.getSigners();
  console.log("Deploying with account:", deployer.address);
  
  // TODO: Bridge tokens from mainnet when going live
  // Remember to set up Chainlink CCIP for cross-chain transfers
  
  const PaymentToken = await hre.ethers.getContractFactory("PaymentToken");
  const token = await PaymentToken.deploy(deployer.address);
  await token.waitForDeployment();
  console.log("PaymentToken deployed to:", await token.getAddress());
  
  const NFCPaymentVault = await hre.ethers.getContractFactory("NFCPaymentVault");
  const vault = await NFCPaymentVault.deploy(
    await token.getAddress(),
    deployer.address
  );
  await vault.waitForDeployment();
  console.log("NFCPaymentVault deployed to:", await vault.getAddress());
  
  // TODO: Register initial merchants
  // You'll need real merchant addresses from partners
  
  // TODO: Set up initial card batch
  // Physical cards need to be programmed with these hashes
  
  console.log("\n=== DEPLOYMENT COMPLETE ===");
  console.log("Token:", await token.getAddress());
  console.log("Vault:", await vault.getAddress());
  
  // TODO: Verify contracts on Etherscan
  // npx hardhat verify --network mainnet <CONTRACT_ADDRESS> <CONSTRUCTOR_ARGS>
  
  // IMPORTANT: Save these addresses to .env for backend
  console.log("\nAdd these to your .env file:");
  console.log(`PAYMENT_TOKEN_ADDRESS=${await token.getAddress()}`);
  console.log(`NFC_VAULT_ADDRESS=${await vault.getAddress()}`);
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });