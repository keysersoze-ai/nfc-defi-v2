import { ethers } from 'ethers';
import { logger } from '../utils/logger';

const VAULT_ABI = [
  "function registerCard(bytes32 cardHash, address owner)",
  "function deposit(bytes32 cardHash, uint256 amount)",
  "function processPayment(bytes32 cardHash, address merchant, uint256 amount)",
  "function stake(bytes32 cardHash, uint256 amount)",
  "function unstake(bytes32 cardHash, uint256 amount)",
  "function getCardInfo(bytes32 cardHash) view returns (address, uint256, uint256, uint256, uint8, bool, uint256, uint256)",
  "event PaymentProcessed(bytes32 indexed cardHash, address indexed merchant, uint256 amount, uint256 rewards)"
];

const TOKEN_ABI = [
  "function approve(address spender, uint256 amount)",
  "function transfer(address to, uint256 amount)",
  "function balanceOf(address account) view returns (uint256)"
];

export class BlockchainService {
  private static instance: BlockchainService;
  private provider!: ethers.Provider;
  private wallet!: ethers.Wallet;
  private vaultContract!: ethers.Contract;
  private tokenContract!: ethers.Contract;
  
  private constructor() {}
  
  static getInstance(): BlockchainService {
    if (!BlockchainService.instance) {
      BlockchainService.instance = new BlockchainService();
    }
    return BlockchainService.instance;
  }
  
  async initialize() {
    try {
      // TODO: Use Infura/Alchemy for production
      // Remember to implement failover providers
      this.provider = new ethers.JsonRpcProvider(
        process.env.RPC_URL || 'http://localhost:8545'
      );
      
      if (!process.env.PRIVATE_KEY) {
        throw new Error('Private key not configured');
      }
      
      this.wallet = new ethers.Wallet(process.env.PRIVATE_KEY, this.provider);
      
      this.vaultContract = new ethers.Contract(
        process.env.NFC_VAULT_ADDRESS!,
        VAULT_ABI,
        this.wallet
      );
      
      this.tokenContract = new ethers.Contract(
        process.env.PAYMENT_TOKEN_ADDRESS!,
        TOKEN_ABI,
        this.wallet
      );
      
      // Listen to payment events
      this.vaultContract.on('PaymentProcessed', this.handlePaymentEvent.bind(this));
      
      logger.info('Blockchain service initialized');
    } catch (error) {
      logger.error('Blockchain initialization failed:', error);
      throw error;
    }
  }
  
  async registerCard(cardHash: string, ownerAddress: string) {
    try {
      const tx = await this.vaultContract.registerCard(cardHash, ownerAddress);
      const receipt = await tx.wait();
      
      logger.info(`Card registered: ${cardHash} for ${ownerAddress}`);
      return receipt;
    } catch (error) {
      logger.error('Card registration failed:', error);
      throw error;
    }
  }
  
  async processPayment(cardHash: string, merchantAddress: string, amount: string) {
    try {
      // TODO: Implement gas price optimization
      // Remember to use EIP-1559 for predictable fees
      
      const amountWei = ethers.parseEther(amount);
      const tx = await this.vaultContract.processPayment(
        cardHash,
        merchantAddress,
        amountWei
      );
      
      const receipt = await tx.wait();
      
      logger.info(`Payment processed: ${amount} from ${cardHash} to ${merchantAddress}`);
      return {
        transactionHash: receipt.hash,
        blockNumber: receipt.blockNumber,
        gasUsed: receipt.gasUsed.toString()
      };
    } catch (error) {
      logger.error('Payment processing failed:', error);
      throw error;
    }
  }
  
  async getCardInfo(cardHash: string) {
    try {
      const info = await this.vaultContract.getCardInfo(cardHash);
      
      return {
        owner: info[0],
        balance: ethers.formatEther(info[1]),
        stakedAmount: ethers.formatEther(info[2]),
        rewardPoints: ethers.formatEther(info[3]),
        tier: Number(info[4]),
        isActive: info[5],
        dailySpent: ethers.formatEther(info[6]),
        dailyLimit: ethers.formatEther(info[7])
      };
    } catch (error) {
      logger.error('Failed to get card info:', error);
      throw error;
    }
  }
  
  async stake(cardHash: string, amount: string) {
    try {
      const amountWei = ethers.parseEther(amount);
      const tx = await this.vaultContract.stake(cardHash, amountWei);
      const receipt = await tx.wait();
      
      logger.info(`Staked ${amount} for card ${cardHash}`);
      return receipt;
    } catch (error) {
      logger.error('Staking failed:', error);
      throw error;
    }
  }
  
  private handlePaymentEvent(cardHash: string, merchant: string, amount: bigint, rewards: bigint) {
    logger.info('Payment event received:', {
      cardHash,
      merchant,
      amount: ethers.formatEther(amount),
      rewards: ethers.formatEther(rewards)
    });
    
    // TODO: Update database with transaction
    // Remember to emit websocket event for real-time updates
  }
  
  async getGasPrice() {
    const feeData = await this.provider.getFeeData();
    return {
      gasPrice: feeData.gasPrice ? ethers.formatUnits(feeData.gasPrice, 'gwei') : null,
      maxFeePerGas: feeData.maxFeePerGas ? ethers.formatUnits(feeData.maxFeePerGas, 'gwei') : null,
      maxPriorityFeePerGas: feeData.maxPriorityFeePerGas ? ethers.formatUnits(feeData.maxPriorityFeePerGas, 'gwei') : null
    };
  }
}