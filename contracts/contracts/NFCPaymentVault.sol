// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/utils/Pausable.sol";

contract NFCPaymentVault is ReentrancyGuard, Ownable, Pausable {
    using SafeERC20 for IERC20;

    struct NFCCard {
        bytes32 cardHash;
        address owner;
        uint256 balance;
        uint256 stakedAmount;
        uint256 rewardPoints;
        uint8 tier;
        bool isActive;
        uint256 dailySpent;
        uint256 lastResetDate;
        uint256 createdAt;
    }

    struct StakeInfo {
        uint256 amount;
        uint256 startTime;
        uint256 apy;
        uint256 accumulatedRewards;
    }

    struct Transaction {
        bytes32 cardHash;
        address merchant;
        uint256 amount;
        uint256 timestamp;
        uint256 rewardsEarned;
    }

    IERC20 public paymentToken;
    
    mapping(bytes32 => NFCCard) public cards;
    mapping(address => bytes32[]) public userCards;
    mapping(bytes32 => StakeInfo) public stakes;
    mapping(address => bool) public merchants;
    mapping(bytes32 => Transaction[]) public cardTransactions;
    
    uint256 public constant PRECISION = 1e18;
    uint256 public constant SECONDS_PER_YEAR = 365 days;
    uint256[] public tierThresholds = [0, 1000e18, 10000e18, 50000e18, 100000e18];
    uint256[] public tierAPY = [500, 750, 1000, 1250, 1500];
    uint256[] public tierCashback = [100, 200, 300, 400, 500];
    uint256[] public dailyLimits = [1000e18, 5000e18, 10000e18, 50000e18, type(uint256).max];
    
    uint256 public totalValueLocked;
    uint256 public platformFeePercentage = 25;
    address public feeCollector;
    
    event CardRegistered(bytes32 indexed cardHash, address indexed owner, uint8 tier);
    event PaymentProcessed(bytes32 indexed cardHash, address indexed merchant, uint256 amount, uint256 rewards);
    event Staked(bytes32 indexed cardHash, uint256 amount, uint256 apy);
    event Unstaked(bytes32 indexed cardHash, uint256 amount, uint256 rewards);
    event RewardsWithdrawn(bytes32 indexed cardHash, uint256 amount);
    event CardUpgraded(bytes32 indexed cardHash, uint8 newTier);
    event MerchantStatusUpdated(address indexed merchant, bool status);

    constructor(address _paymentToken, address _initialOwner) Ownable(_initialOwner) {
        paymentToken = IERC20(_paymentToken);
        feeCollector = _initialOwner;
    }

    function registerCard(bytes32 _cardHash, address _owner) external onlyOwner {
        require(cards[_cardHash].owner == address(0), "Card already registered");
        require(_owner != address(0), "Invalid owner");
        
        cards[_cardHash] = NFCCard({
            cardHash: _cardHash,
            owner: _owner,
            balance: 0,
            stakedAmount: 0,
            rewardPoints: 0,
            tier: 0,
            isActive: true,
            dailySpent: 0,
            lastResetDate: block.timestamp,
            createdAt: block.timestamp
        });
        
        userCards[_owner].push(_cardHash);
        emit CardRegistered(_cardHash, _owner, 0);
    }

    function deposit(bytes32 _cardHash, uint256 _amount) external nonReentrant {
        NFCCard storage card = cards[_cardHash];
        require(card.isActive, "Card not active");
        require(msg.sender == card.owner, "Not card owner");
        require(_amount > 0, "Invalid amount");
        
        paymentToken.safeTransferFrom(msg.sender, address(this), _amount);
        card.balance += _amount;
        
        _updateTier(_cardHash);
    }

    function processPayment(
        bytes32 _cardHash,
        address _merchant,
        uint256 _amount
    ) external nonReentrant whenNotPaused {
        require(merchants[_merchant], "Invalid merchant");
        NFCCard storage card = cards[_cardHash];
        require(card.isActive, "Card not active");
        require(card.balance >= _amount, "Insufficient balance");
        
        _resetDailyLimit(_cardHash);
        require(card.dailySpent + _amount <= dailyLimits[card.tier], "Daily limit exceeded");
        
        uint256 cashback = (_amount * tierCashback[card.tier]) / 10000;
        uint256 platformFee = (_amount * platformFeePercentage) / 10000;
        uint256 merchantAmount = _amount - platformFee;
        
        card.balance -= _amount;
        card.dailySpent += _amount;
        card.rewardPoints += cashback;
        
        paymentToken.safeTransfer(_merchant, merchantAmount);
        paymentToken.safeTransfer(feeCollector, platformFee);
        
        cardTransactions[_cardHash].push(Transaction({
            cardHash: _cardHash,
            merchant: _merchant,
            amount: _amount,
            timestamp: block.timestamp,
            rewardsEarned: cashback
        }));
        
        emit PaymentProcessed(_cardHash, _merchant, _amount, cashback);
    }

    function stake(bytes32 _cardHash, uint256 _amount) external nonReentrant {
        NFCCard storage card = cards[_cardHash];
        require(card.isActive, "Card not active");
        require(msg.sender == card.owner, "Not card owner");
        require(card.balance >= _amount, "Insufficient balance");
        require(_amount > 0, "Invalid amount");
        
        StakeInfo storage stakeInfo = stakes[_cardHash];
        
        if (stakeInfo.amount > 0) {
            uint256 rewards = calculateStakeRewards(_cardHash);
            stakeInfo.accumulatedRewards += rewards;
        }
        
        card.balance -= _amount;
        card.stakedAmount += _amount;
        totalValueLocked += _amount;
        
        stakeInfo.amount += _amount;
        stakeInfo.startTime = block.timestamp;
        stakeInfo.apy = tierAPY[card.tier];
        
        _updateTier(_cardHash);
        emit Staked(_cardHash, _amount, stakeInfo.apy);
    }

    function unstake(bytes32 _cardHash, uint256 _amount) external nonReentrant {
        NFCCard storage card = cards[_cardHash];
        StakeInfo storage stakeInfo = stakes[_cardHash];
        
        require(card.isActive, "Card not active");
        require(msg.sender == card.owner, "Not card owner");
        require(stakeInfo.amount >= _amount, "Insufficient staked amount");
        
        uint256 rewards = calculateStakeRewards(_cardHash);
        uint256 totalRewards = rewards + stakeInfo.accumulatedRewards;
        
        card.stakedAmount -= _amount;
        card.balance += _amount + totalRewards;
        totalValueLocked -= _amount;
        
        stakeInfo.amount -= _amount;
        stakeInfo.accumulatedRewards = 0;
        stakeInfo.startTime = block.timestamp;
        
        _updateTier(_cardHash);
        emit Unstaked(_cardHash, _amount, totalRewards);
    }

    function calculateStakeRewards(bytes32 _cardHash) public view returns (uint256) {
        StakeInfo memory stakeInfo = stakes[_cardHash];
        if (stakeInfo.amount == 0) return 0;
        
        uint256 timeElapsed = block.timestamp - stakeInfo.startTime;
        uint256 rewards = (stakeInfo.amount * stakeInfo.apy * timeElapsed) / (10000 * SECONDS_PER_YEAR);
        
        return rewards;
    }

    function withdrawRewards(bytes32 _cardHash) external nonReentrant {
        NFCCard storage card = cards[_cardHash];
        require(card.isActive, "Card not active");
        require(msg.sender == card.owner, "Not card owner");
        require(card.rewardPoints > 0, "No rewards available");
        
        uint256 rewardAmount = card.rewardPoints;
        card.rewardPoints = 0;
        card.balance += rewardAmount;
        
        emit RewardsWithdrawn(_cardHash, rewardAmount);
    }

    function _updateTier(bytes32 _cardHash) private {
        NFCCard storage card = cards[_cardHash];
        uint256 totalValue = card.balance + card.stakedAmount;
        
        uint8 newTier = 0;
        for (uint8 i = uint8(tierThresholds.length - 1); i > 0; i--) {
            if (totalValue >= tierThresholds[i]) {
                newTier = i;
                break;
            }
        }
        
        if (newTier != card.tier) {
            card.tier = newTier;
            emit CardUpgraded(_cardHash, newTier);
        }
    }

    function _resetDailyLimit(bytes32 _cardHash) private {
        NFCCard storage card = cards[_cardHash];
        if (block.timestamp >= card.lastResetDate + 1 days) {
            card.dailySpent = 0;
            card.lastResetDate = block.timestamp;
        }
    }

    function updateMerchant(address _merchant, bool _status) external onlyOwner {
        merchants[_merchant] = _status;
        emit MerchantStatusUpdated(_merchant, _status);
    }

    function setFeeCollector(address _newCollector) external onlyOwner {
        require(_newCollector != address(0), "Invalid address");
        feeCollector = _newCollector;
    }

    function setPlatformFee(uint256 _newFee) external onlyOwner {
        require(_newFee <= 500, "Fee too high");
        platformFeePercentage = _newFee;
    }

    function pauseContract() external onlyOwner {
        _pause();
    }

    function unpauseContract() external onlyOwner {
        _unpause();
    }

    function getCardInfo(bytes32 _cardHash) external view returns (
        address owner,
        uint256 balance,
        uint256 stakedAmount,
        uint256 rewardPoints,
        uint8 tier,
        bool isActive,
        uint256 dailySpent,
        uint256 dailyLimit
    ) {
        NFCCard memory card = cards[_cardHash];
        return (
            card.owner,
            card.balance,
            card.stakedAmount,
            card.rewardPoints,
            card.tier,
            card.isActive,
            card.dailySpent,
            dailyLimits[card.tier]
        );
    }

    function getUserCards(address _user) external view returns (bytes32[] memory) {
        return userCards[_user];
    }

    function getCardTransactions(bytes32 _cardHash, uint256 _limit) external view returns (Transaction[] memory) {
        Transaction[] memory txs = cardTransactions[_cardHash];
        uint256 length = txs.length;
        
        if (_limit == 0 || _limit > length) {
            return txs;
        }
        
        Transaction[] memory recentTxs = new Transaction[](_limit);
        uint256 startIndex = length - _limit;
        
        for (uint256 i = 0; i < _limit; i++) {
            recentTxs[i] = txs[startIndex + i];
        }
        
        return recentTxs;
    }
}