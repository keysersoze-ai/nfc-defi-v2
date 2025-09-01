const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-toolbox/network-helpers");

describe("NFCPaymentVault", function () {
  let vault, token;
  let owner, user1, user2, merchant;
  let cardHash1, cardHash2;

  beforeEach(async function () {
    [owner, user1, user2, merchant] = await ethers.getSigners();
    
    const Token = await ethers.getContractFactory("PaymentToken");
    token = await Token.deploy(owner.address);
    
    const Vault = await ethers.getContractFactory("NFCPaymentVault");
    vault = await Vault.deploy(await token.getAddress(), owner.address);
    
    cardHash1 = ethers.id("CARD_001");
    cardHash2 = ethers.id("CARD_002");
    
    await token.transfer(user1.address, ethers.parseEther("10000"));
    await token.transfer(user2.address, ethers.parseEther("10000"));
    
    await token.connect(user1).approve(await vault.getAddress(), ethers.MaxUint256);
    await token.connect(user2).approve(await vault.getAddress(), ethers.MaxUint256);
  });

  describe("Card Registration", function () {
    it("Should register a new card", async function () {
      await expect(vault.registerCard(cardHash1, user1.address))
        .to.emit(vault, "CardRegistered")
        .withArgs(cardHash1, user1.address, 0);
      
      const cardInfo = await vault.getCardInfo(cardHash1);
      expect(cardInfo.owner).to.equal(user1.address);
      expect(cardInfo.isActive).to.be.true;
    });

    it("Should prevent duplicate card registration", async function () {
      await vault.registerCard(cardHash1, user1.address);
      await expect(vault.registerCard(cardHash1, user2.address))
        .to.be.revertedWith("Card already registered");
    });

    it("Should track user cards", async function () {
      await vault.registerCard(cardHash1, user1.address);
      await vault.registerCard(cardHash2, user1.address);
      
      const userCards = await vault.getUserCards(user1.address);
      expect(userCards.length).to.equal(2);
      expect(userCards[0]).to.equal(cardHash1);
      expect(userCards[1]).to.equal(cardHash2);
    });
  });

  describe("Deposits", function () {
    beforeEach(async function () {
      await vault.registerCard(cardHash1, user1.address);
    });

    it("Should allow card owner to deposit", async function () {
      const depositAmount = ethers.parseEther("1000");
      await vault.connect(user1).deposit(cardHash1, depositAmount);
      
      const cardInfo = await vault.getCardInfo(cardHash1);
      expect(cardInfo.balance).to.equal(depositAmount);
    });

    it("Should prevent non-owner deposits", async function () {
      const depositAmount = ethers.parseEther("1000");
      await expect(vault.connect(user2).deposit(cardHash1, depositAmount))
        .to.be.revertedWith("Not card owner");
    });

    it("Should update tier on deposit", async function () {
      const largeDeposit = ethers.parseEther("15000");
      await vault.connect(user1).deposit(cardHash1, largeDeposit);
      
      const cardInfo = await vault.getCardInfo(cardHash1);
      expect(cardInfo.tier).to.equal(2);
    });
  });

  describe("Payments", function () {
    beforeEach(async function () {
      await vault.registerCard(cardHash1, user1.address);
      await vault.connect(user1).deposit(cardHash1, ethers.parseEther("5000"));
      await vault.updateMerchant(merchant.address, true);
    });

    it("Should process payment successfully", async function () {
      const paymentAmount = ethers.parseEther("100");
      const initialMerchantBalance = await token.balanceOf(merchant.address);
      
      await vault.processPayment(cardHash1, merchant.address, paymentAmount);
      
      const cardInfo = await vault.getCardInfo(cardHash1);
      expect(cardInfo.balance).to.equal(ethers.parseEther("4900"));
      
      const merchantBalance = await token.balanceOf(merchant.address);
      const platformFee = (paymentAmount * 25n) / 10000n;
      const expectedMerchantAmount = paymentAmount - platformFee;
      expect(merchantBalance - initialMerchantBalance).to.equal(expectedMerchantAmount);
    });

    it("Should earn cashback rewards", async function () {
      const paymentAmount = ethers.parseEther("100");
      await vault.processPayment(cardHash1, merchant.address, paymentAmount);
      
      const cardInfo = await vault.getCardInfo(cardHash1);
      const expectedCashback = (paymentAmount * 100n) / 10000n;
      expect(cardInfo.rewardPoints).to.equal(expectedCashback);
    });

    it("Should enforce daily limits", async function () {
      const paymentAmount = ethers.parseEther("600");
      await vault.processPayment(cardHash1, merchant.address, paymentAmount);
      
      await expect(vault.processPayment(cardHash1, merchant.address, paymentAmount))
        .to.be.revertedWith("Daily limit exceeded");
    });

    it("Should reset daily limit after 24 hours", async function () {
      const paymentAmount = ethers.parseEther("600");
      await vault.processPayment(cardHash1, merchant.address, paymentAmount);
      
      await time.increase(24 * 60 * 60);
      
      await expect(vault.processPayment(cardHash1, merchant.address, paymentAmount))
        .to.not.be.reverted;
    });
  });

  describe("Staking", function () {
    beforeEach(async function () {
      await vault.registerCard(cardHash1, user1.address);
      await vault.connect(user1).deposit(cardHash1, ethers.parseEther("5000"));
    });

    it("Should stake tokens successfully", async function () {
      const stakeAmount = ethers.parseEther("1000");
      await expect(vault.connect(user1).stake(cardHash1, stakeAmount))
        .to.emit(vault, "Staked");
      
      const cardInfo = await vault.getCardInfo(cardHash1);
      expect(cardInfo.balance).to.equal(ethers.parseEther("4000"));
      expect(cardInfo.stakedAmount).to.equal(stakeAmount);
    });

    it("Should calculate rewards correctly", async function () {
      const stakeAmount = ethers.parseEther("1000");
      await vault.connect(user1).stake(cardHash1, stakeAmount);
      
      await time.increase(365 * 24 * 60 * 60);
      
      const rewards = await vault.calculateStakeRewards(cardHash1);
      const expectedRewards = (stakeAmount * 500n) / 10000n;
      expect(rewards).to.be.closeTo(expectedRewards, ethers.parseEther("1"));
    });

    it("Should unstake with rewards", async function () {
      const stakeAmount = ethers.parseEther("1000");
      await vault.connect(user1).stake(cardHash1, stakeAmount);
      
      await time.increase(180 * 24 * 60 * 60);
      
      await vault.connect(user1).unstake(cardHash1, stakeAmount);
      
      const cardInfo = await vault.getCardInfo(cardHash1);
      expect(cardInfo.balance).to.be.gt(ethers.parseEther("5000"));
      expect(cardInfo.stakedAmount).to.equal(0);
    });
  });

  describe("Tier System", function () {
    beforeEach(async function () {
      await vault.registerCard(cardHash1, user1.address);
    });

    it("Should upgrade tier based on total value", async function () {
      await vault.connect(user1).deposit(cardHash1, ethers.parseEther("1000"));
      let cardInfo = await vault.getCardInfo(cardHash1);
      expect(cardInfo.tier).to.equal(1);
      
      await vault.connect(user1).deposit(cardHash1, ethers.parseEther("9000"));
      cardInfo = await vault.getCardInfo(cardHash1);
      expect(cardInfo.tier).to.equal(2);
      
      await vault.connect(user1).deposit(cardHash1, ethers.parseEther("40000"));
      cardInfo = await vault.getCardInfo(cardHash1);
      expect(cardInfo.tier).to.equal(3);
    });

    it("Should have different APY for different tiers", async function () {
      await vault.connect(user1).deposit(cardHash1, ethers.parseEther("60000"));
      
      const cardInfo = await vault.getCardInfo(cardHash1);
      expect(cardInfo.tier).to.equal(3);
      
      await vault.connect(user1).stake(cardHash1, ethers.parseEther("10000"));
      
      await time.increase(365 * 24 * 60 * 60);
      
      const rewards = await vault.calculateStakeRewards(cardHash1);
      const expectedRewards = (ethers.parseEther("10000") * 1250n) / 10000n;
      expect(rewards).to.be.closeTo(expectedRewards, ethers.parseEther("1"));
    });
  });

  describe("Admin Functions", function () {
    it("Should allow owner to update merchant status", async function () {
      await expect(vault.updateMerchant(merchant.address, true))
        .to.emit(vault, "MerchantStatusUpdated")
        .withArgs(merchant.address, true);
      
      expect(await vault.merchants(merchant.address)).to.be.true;
    });

    it("Should allow owner to pause contract", async function () {
      await vault.pauseContract();
      
      await vault.registerCard(cardHash1, user1.address);
      await vault.connect(user1).deposit(cardHash1, ethers.parseEther("1000"));
      await vault.updateMerchant(merchant.address, true);
      
      await expect(vault.processPayment(cardHash1, merchant.address, ethers.parseEther("100")))
        .to.be.revertedWith("Pausable: paused");
    });

    it("Should allow owner to update platform fee", async function () {
      await vault.setPlatformFee(50);
      expect(await vault.platformFeePercentage()).to.equal(50);
    });

    it("Should prevent excessive platform fee", async function () {
      await expect(vault.setPlatformFee(600))
        .to.be.revertedWith("Fee too high");
    });
  });

  describe("Transaction History", function () {
    beforeEach(async function () {
      await vault.registerCard(cardHash1, user1.address);
      await vault.connect(user1).deposit(cardHash1, ethers.parseEther("5000"));
      await vault.updateMerchant(merchant.address, true);
    });

    it("Should track transaction history", async function () {
      await vault.processPayment(cardHash1, merchant.address, ethers.parseEther("100"));
      await vault.processPayment(cardHash1, merchant.address, ethers.parseEther("200"));
      
      const transactions = await vault.getCardTransactions(cardHash1, 0);
      expect(transactions.length).to.equal(2);
      expect(transactions[0].amount).to.equal(ethers.parseEther("100"));
      expect(transactions[1].amount).to.equal(ethers.parseEther("200"));
    });

    it("Should return limited transaction history", async function () {
      for (let i = 0; i < 5; i++) {
        await vault.processPayment(cardHash1, merchant.address, ethers.parseEther("50"));
      }
      
      const recentTxs = await vault.getCardTransactions(cardHash1, 3);
      expect(recentTxs.length).to.equal(3);
    });
  });
});