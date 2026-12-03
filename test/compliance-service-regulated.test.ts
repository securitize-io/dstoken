import hre from 'hardhat';
import { expect } from 'chai';
import { loadFixture, time } from '@nomicfoundation/hardhat-toolbox/network-helpers';
import { deployDSTokenRegulated, INVESTORS } from './utils/fixture';
import { registerInvestor } from './utils/test-helper';
import { DSConstants } from '../utils/globals';

describe('Compliance Service Regulated Unit Tests', function() {

  describe('Validate issuance(recordIssuance):', function() {
    describe('Creation', function() {
      it('Should fail when trying to initialize twice', async function() {
        const { complianceService } = await loadFixture(deployDSTokenRegulated);
        await expect(complianceService.initialize()).revertedWithCustomError(complianceService, 'InvalidInitialization');
      });

      it('Should get version correctly', async function() {
        const { complianceService } = await loadFixture(deployDSTokenRegulated);
        expect( await complianceService.getInitializedVersion()).to.equal(1);
      });

      it('Should get implementation address correctly', async function() {
        const { complianceService } = await loadFixture(deployDSTokenRegulated);
        expect( await complianceService.getImplementationAddress()).to.be.exist;
      });
    });

    it('Should revert due to not token call', async function() {
      const [wallet] = await hre.ethers.getSigners();
      const { complianceService, dsToken } = await loadFixture(deployDSTokenRegulated);

      await dsToken.setCap(1000);
      await expect(complianceService.validateIssuance(wallet, 100, await time.latest())).revertedWith('This function can only called by the associated token');
    });

    it('Should issue tokens', async function() {
      const [wallet] = await hre.ethers.getSigners();
      const { dsToken, registryService } = await loadFixture(deployDSTokenRegulated);
      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, wallet, registryService);

      await dsToken.setCap(1000);
      await dsToken.issueTokens(wallet, 100);
      expect(await dsToken.balanceOf(wallet)).equal(100);
    });

    it('Should issue tokens even when the token is paused', async function() {
      const [wallet] = await hre.ethers.getSigners();
      const { dsToken, registryService } = await loadFixture(deployDSTokenRegulated);

      await dsToken.pause();
      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, wallet, registryService);

      await dsToken.setCap(1000);
      await dsToken.issueTokens(wallet, 100);
      expect(await dsToken.balanceOf(wallet)).equal(100);
    });
  });

  describe('Validate(recordTransfer)', function() {
    it('Should revert due to Wallet Not In Registry Service when destination is special wallet', async function() {
      const [wallet, issuerWallet] = await hre.ethers.getSigners();
      const { dsToken, registryService, walletManager, trustService } = await loadFixture(deployDSTokenRegulated);

      await trustService.setRole(issuerWallet, DSConstants.roles.ISSUER);
      await walletManager.addIssuerWallet(issuerWallet);

      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, wallet, registryService);
      await dsToken.setCap(1000);
      await dsToken.issueTokens(wallet, 100);
      await expect(dsToken.transfer(issuerWallet, 100)).revertedWith('Wallet not in registry service');
    });

    it('Should revert due to Wallet Not In Registry Service', async function() {
      const [wallet, wallet2] = await hre.ethers.getSigners();
      const { dsToken, registryService } = await loadFixture(deployDSTokenRegulated);

      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, wallet, registryService);
      await dsToken.setCap(1000);
      await dsToken.issueTokens(wallet, 100);
      await expect(dsToken.transfer(wallet2, 100)).revertedWith('Wallet not in registry service');
    });

    it('Should revert due to Wallet has not enough tokens', async function() {
      const [wallet, wallet2] = await hre.ethers.getSigners();
      const { dsToken, registryService } = await loadFixture(deployDSTokenRegulated);

      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, wallet, registryService);
      await dsToken.setCap(1000);
      await expect(dsToken.transfer(wallet2, 100)).revertedWith('Not enough tokens');
    });

    it('Pre transfer check with tokens locked', async function() {
      const [wallet, wallet2] = await hre.ethers.getSigners();
      const { dsToken, registryService, lockManager } = await loadFixture(deployDSTokenRegulated);

      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, wallet, registryService);
      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_2, wallet2, registryService);

      await dsToken.setCap(1000);
      await dsToken.issueTokens(wallet, 100);

      await lockManager.addManualLockRecord(wallet, 95, '', await time.latest() + 1000);
      await expect(dsToken.transfer(wallet2, 100)).revertedWith('Tokens locked');
    });

    it('Should decrease total investors value when an investor transfers its whole balance to an existing holder', async function() {
      const [wallet, wallet2] = await hre.ethers.getSigners();
      const { dsToken, registryService, complianceService } = await loadFixture(deployDSTokenRegulated);
      expect(await complianceService.getTotalInvestorsCount()).equal(0);

      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, wallet, registryService);
      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_2, wallet2, registryService);

      await dsToken.setCap(1000);
      await dsToken.issueTokens(wallet, 100);
      await dsToken.issueTokens(wallet2, 100);

      expect(await complianceService.getTotalInvestorsCount()).equal(2);
      await dsToken.transfer(wallet2, 100);
      expect(await complianceService.getTotalInvestorsCount()).equal(1);
    });

    it('Should keep total investors value when the whole balance moves to a new holder, and increase it on a partial transfer', async function() {
      const [wallet, wallet2] = await hre.ethers.getSigners();
      const { dsToken, registryService, complianceService } = await loadFixture(deployDSTokenRegulated);
      expect(await complianceService.getTotalInvestorsCount()).equal(0);

      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, wallet, registryService);
      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_2, wallet2, registryService);

      await dsToken.setCap(1000);
      await dsToken.issueTokens(wallet, 100);

      expect(await complianceService.getTotalInvestorsCount()).equal(1);
      await dsToken.transfer(wallet2, 100);
      expect(await complianceService.getTotalInvestorsCount()).equal(1);
      await dsToken.connect(wallet2).transfer(wallet, 40);
      expect(await complianceService.getTotalInvestorsCount()).equal(2);
    });

    it('Should not be able to transfer tokens because of 1 year lock for US investors', async function() {
      const [wallet, wallet2] = await hre.ethers.getSigners();
      const { dsToken, registryService, complianceConfigurationService } = await loadFixture(deployDSTokenRegulated);

      await complianceConfigurationService.setAll(
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 150, INVESTORS.Time.YEARS, 0, 0],
        [true, false, false, false, false]
      );

      await complianceConfigurationService.setCountryCompliance(INVESTORS.Country.USA, INVESTORS.Compliance.US);

      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, wallet, registryService);
      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_2, wallet2, registryService);

      await registryService.setCountry(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, INVESTORS.Country.USA);
      await registryService.setCountry(INVESTORS.INVESTOR_ID.INVESTOR_ID_2, INVESTORS.Country.USA);

      await dsToken.setCap(1000);
      await dsToken.issueTokens(wallet, 100);
      const tokenFromInvestor = await dsToken.connect(wallet);
      await expect(tokenFromInvestor.transfer(wallet2, 100)).revertedWith('Under lock-up');
    });

    it('Should not be able to transfer tokens due to full transfer enabled', async function() {
      const [wallet, wallet2] = await hre.ethers.getSigners();
      const { dsToken, registryService, complianceConfigurationService } = await loadFixture(deployDSTokenRegulated);

      await complianceConfigurationService.setAll(
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 150, INVESTORS.Time.YEARS, 0, 0],
        [true, false, false, false, false]
      );

      await complianceConfigurationService.setCountryCompliance(INVESTORS.Country.USA, INVESTORS.Compliance.US);

      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, wallet, registryService);
      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_2, wallet2, registryService);

      await registryService.setCountry(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, INVESTORS.Country.USA);
      await registryService.setCountry(INVESTORS.INVESTOR_ID.INVESTOR_ID_2, INVESTORS.Country.USA);

      await dsToken.setCap(1000);
      await dsToken.issueTokens(wallet, 100);
      const tokenFromInvestor = await dsToken.connect(wallet);
      await time.increase(370 * INVESTORS.Time.DAYS);
      await expect(tokenFromInvestor.transfer(wallet2, 50)).revertedWith('Only full transfer');
    });

    it('Should be able to transfer tokens before 1 year to platform account', async function() {
      const [wallet, wallet2] = await hre.ethers.getSigners();
      const {
        dsToken,
        registryService,
        complianceConfigurationService,
        walletManager
      } = await loadFixture(deployDSTokenRegulated);

      await walletManager.addPlatformWallet(wallet2);

      await complianceConfigurationService.setAll(
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 150, INVESTORS.Time.YEARS, 0, 0],
        [true, false, false, false, false]
      );

      await complianceConfigurationService.setCountryCompliance(INVESTORS.Country.USA, INVESTORS.Compliance.US);

      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, wallet, registryService);

      await registryService.setCountry(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, INVESTORS.Country.USA);

      await dsToken.setCap(1000);
      await dsToken.issueTokens(wallet, 100);
      const tokenFromInvestor = await dsToken.connect(wallet);
      await tokenFromInvestor.transfer(wallet2, 100);
      expect(await dsToken.balanceOf(wallet)).equal(0);
      expect(await dsToken.balanceOf(wallet2)).equal(100);
    });

    it('Should prevent chinese investors', async function() {
      const [wallet, wallet2] = await hre.ethers.getSigners();
      const { dsToken, registryService, complianceConfigurationService } = await loadFixture(deployDSTokenRegulated);

      await complianceConfigurationService.setCountryCompliance(INVESTORS.Country.CHINA, INVESTORS.Compliance.FORBIDDEN);
      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, wallet, registryService);
      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_2, wallet2, registryService);
      await registryService.setCountry(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, INVESTORS.Country.USA);
      await registryService.setCountry(INVESTORS.INVESTOR_ID.INVESTOR_ID_2, INVESTORS.Country.CHINA);

      await dsToken.setCap(1000);
      await dsToken.issueTokens(wallet, 100);
      await expect(dsToken.transfer(wallet2, 50)).revertedWith('Destination restricted');
    });
  });

  describe('Validate burn', function() {
    it('Should revert due to trying burn tokens for account with NONE permissions', async function() {
      const [owner, unauthorized] = await hre.ethers.getSigners();
      const { dsToken, registryService, complianceConfigurationService } = await loadFixture(deployDSTokenRegulated);
      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, owner, registryService);
      await dsToken.setCap(1000);
      await dsToken.issueTokens(owner, 100);

      const dsTokenFromUnauthorized = await dsToken.connect(unauthorized);
      await expect(dsTokenFromUnauthorized.burn(owner, 100, 'test')).revertedWith('Insufficient trust level');
    });

    it('Should decrease total investors value when the whole balance is burned', async function() {
      const [wallet] = await hre.ethers.getSigners();
      const { dsToken, registryService, complianceService } = await loadFixture(deployDSTokenRegulated);
      expect(await complianceService.getTotalInvestorsCount()).equal(0);

      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, wallet, registryService);
      await dsToken.setCap(1000);
      await dsToken.issueTokens(wallet, 100);
      expect(await dsToken.balanceOf(wallet)).equal(100);
      expect(await complianceService.getTotalInvestorsCount()).equal(1);
      await dsToken.burn(wallet, 40, 'test');
      expect(await complianceService.getTotalInvestorsCount()).equal(1);
      await dsToken.burn(wallet, 60, 'test');
      expect(await complianceService.getTotalInvestorsCount()).equal(0);
      expect(await dsToken.balanceOf(wallet)).equal(0);
    });
  });

  describe('Validate seize', function() {
    it('Should revert due to trying seize tokens for account with NONE permissions', async function() {
      const [owner, wallet, unauthorized] = await hre.ethers.getSigners();
      const { dsToken, registryService } = await loadFixture(deployDSTokenRegulated);
      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, owner, registryService);
      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_2, wallet, registryService);
      await dsToken.setCap(1000);
      await dsToken.issueTokens(owner, 100);

      const dsTokenFromUnauthorized = await dsToken.connect(unauthorized);
      await expect(dsTokenFromUnauthorized.seize(owner, wallet, 100, 'test')).revertedWith('Insufficient trust level');
    });

    it('Should decrease total investors value when the whole balance is seized', async function() {
      const [wallet, wallet2] = await hre.ethers.getSigners();
      const { dsToken, registryService, complianceService, walletManager } = await loadFixture(deployDSTokenRegulated);
      expect(await complianceService.getTotalInvestorsCount()).equal(0);

      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, wallet, registryService);
      await dsToken.setCap(1000);
      await dsToken.issueTokens(wallet, 100);
      expect(await dsToken.balanceOf(wallet)).equal(100);
      expect(await complianceService.getTotalInvestorsCount()).equal(1);

      await walletManager.addIssuerWallet(wallet2);
      await dsToken.seize(wallet, wallet2, 40, 'test');
      expect(await complianceService.getTotalInvestorsCount()).equal(1);
      await dsToken.seize(wallet, wallet2, 60, 'test');

      expect(await complianceService.getTotalInvestorsCount()).equal(0);
      expect(await dsToken.balanceOf(wallet)).equal(0);
    });
  });

  describe('Pre transfer check', function() {
    it('Pre transfer check with paused', async function() {
      const [wallet, wallet2] = await hre.ethers.getSigners();
      const { dsToken, registryService, complianceService } = await loadFixture(deployDSTokenRegulated);

      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, wallet, registryService);
      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_2, wallet2, registryService);

      await dsToken.setCap(1000);
      await dsToken.issueTokens(wallet, 100);
      await dsToken.pause();

      const res = await complianceService.preTransferCheck(wallet, wallet2, 10);
      expect(res[0]).equal(10);
      expect(res[1]).equal('Token paused');
    });

    it('Pre transfer check with not enough tokens', async function() {
      const [wallet, wallet2] = await hre.ethers.getSigners();
      const { registryService, complianceService } = await loadFixture(deployDSTokenRegulated);

      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, wallet, registryService);
      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_2, wallet2, registryService);

      const res = await complianceService.preTransferCheck(wallet, wallet2, 10);
      expect(res[0]).equal(15);
      expect(res[1]).equal('Not enough tokens');
    });

    it('Pre transfer check when transfer to platform special wallet', async function() {
      const [wallet, wallet2] = await hre.ethers.getSigners();
      const { registryService, complianceService, walletManager, dsToken } = await loadFixture(deployDSTokenRegulated);

      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, wallet, registryService);
      await walletManager.addIssuerWallet(wallet2);

      await dsToken.setCap(1000);
      await dsToken.issueTokens(wallet, 100);

      const res = await complianceService.preTransferCheck(wallet, wallet2, 10);
      expect(res[0]).equal(20);
      expect(res[1]).equal('Wallet not in registry service');
    });

    it('Pre transfer check with tokens locked', async function() {
      const [wallet, wallet2] = await hre.ethers.getSigners();
      const { registryService, complianceService, dsToken, lockManager } = await loadFixture(deployDSTokenRegulated);

      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, wallet, registryService);
      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_2, wallet2, registryService);

      await dsToken.setCap(1000);
      await dsToken.issueTokens(wallet, 100);

      await lockManager.addManualLockRecord(wallet, 95, '', await time.latest() + 1000);

      const res = await complianceService.preTransferCheck(wallet, wallet2, 10);
      expect(res[0]).equal(16);
      expect(res[1]).equal('Tokens locked');
    });

    it('Pre transfer check with tokens locked for 1 year (For Us investors)', async function() {
      const [wallet, wallet2] = await hre.ethers.getSigners();
      const {
        dsToken,
        registryService,
        complianceConfigurationService,
        complianceService
      } = await loadFixture(deployDSTokenRegulated);

      await complianceConfigurationService.setAll(
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 150, INVESTORS.Time.YEARS, 0, 0],
        [true, false, false, false, false]
      );

      await complianceConfigurationService.setCountryCompliance(INVESTORS.Country.USA, INVESTORS.Compliance.US);

      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, wallet, registryService);
      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_2, wallet2, registryService);

      await registryService.setCountry(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, INVESTORS.Country.USA);
      await registryService.setCountry(INVESTORS.INVESTOR_ID.INVESTOR_ID_2, INVESTORS.Country.USA);

      await dsToken.setCap(1000);
      await dsToken.issueTokens(wallet, 100);

      const res = await complianceService.preTransferCheck(wallet, wallet2, 10);
      expect(res[0]).equal(32);
      expect(res[1]).equal('Under lock-up');
    });

    it('Pre transfer check with force accredited', async function() {
      const [wallet, wallet2] = await hre.ethers.getSigners();
      const {
        dsToken,
        registryService,
        complianceConfigurationService,
        complianceService
      } = await loadFixture(deployDSTokenRegulated);

      await complianceConfigurationService.setAll(
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 150, INVESTORS.Time.YEARS, 0, 0],
        [true, false, false, false, false]
      );

      await complianceConfigurationService.setCountryCompliance(INVESTORS.Country.USA, INVESTORS.Compliance.US);
      await complianceConfigurationService.setCountryCompliance(INVESTORS.Country.FRANCE, INVESTORS.Compliance.EU);

      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, wallet, registryService);
      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_2, wallet2, registryService);

      await registryService.setCountry(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, INVESTORS.Country.USA);
      await registryService.setCountry(INVESTORS.INVESTOR_ID.INVESTOR_ID_2, INVESTORS.Country.FRANCE);

      await dsToken.setCap(1000);
      await dsToken.issueTokens(wallet2, 100);

      await complianceConfigurationService.setBlockFlowbackEndTime(1);
      await complianceConfigurationService.setForceAccredited(true);

      const res = await complianceService.preTransferCheck(wallet2, wallet, 10);
      expect(res[0]).equal(61);
      expect(res[1]).equal('Only accredited');
    });

    it('Pre transfer check with US force accredited', async function() {
      const [wallet, wallet2] = await hre.ethers.getSigners();
      const {
        dsToken,
        registryService,
        complianceConfigurationService,
        complianceService
      } = await loadFixture(deployDSTokenRegulated);

      await complianceConfigurationService.setAll(
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 150, INVESTORS.Time.YEARS, 0, 0],
        [true, false, false, false, false]
      );

      await complianceConfigurationService.setCountryCompliance(INVESTORS.Country.USA, INVESTORS.Compliance.US);
      await complianceConfigurationService.setCountryCompliance(INVESTORS.Country.FRANCE, INVESTORS.Compliance.EU);

      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, wallet, registryService);
      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_2, wallet2, registryService);

      await registryService.setCountry(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, INVESTORS.Country.USA);
      await registryService.setCountry(INVESTORS.INVESTOR_ID.INVESTOR_ID_2, INVESTORS.Country.FRANCE);

      await dsToken.setCap(1000);
      await dsToken.issueTokens(wallet2, 100);

      await complianceConfigurationService.setBlockFlowbackEndTime(1);
      await complianceConfigurationService.setForceAccreditedUS(true);

      const res = await complianceService.preTransferCheck(wallet2, wallet, 10);
      expect(res[0]).equal(62);
      expect(res[1]).equal('Only us accredited');
    });

    it('Pre transfer check for full transfer - should return code 50', async function () {
      const [wallet, wallet2] = await hre.ethers.getSigners();
      const { dsToken, registryService, complianceConfigurationService, complianceService } = await loadFixture(deployDSTokenRegulated);

      await complianceConfigurationService.setAll(
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 150, INVESTORS.Time.YEARS, 0, 0],
        [true, false, false, false, false]
      );

      await complianceConfigurationService.setCountryCompliance(INVESTORS.Country.USA, INVESTORS.Compliance.US);

      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, wallet, registryService);
      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_2, wallet2, registryService);

      await registryService.setCountry(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, INVESTORS.Country.USA);
      await registryService.setCountry(INVESTORS.INVESTOR_ID.INVESTOR_ID_2, INVESTORS.Country.USA);

      await dsToken.setCap(1000);
      await dsToken.issueTokens(wallet, 100);
      await time.increase(370 * INVESTORS.Time.DAYS);

      const res = await complianceService.preTransferCheck(wallet, wallet2, 10);
      expect(res[0]).equal(50);
      expect(res[1]).equal('Only full transfer');
    });

    it('Pre transfer check with world wide force full transfer', async function () {
      const [wallet, wallet2] = await hre.ethers.getSigners();
      const { dsToken, registryService, complianceConfigurationService, complianceService } = await loadFixture(deployDSTokenRegulated);

      await complianceConfigurationService.setAll(
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 150, INVESTORS.Time.YEARS, 0, 0],
        [true, false, false, false, false]
      );

      await complianceConfigurationService.setCountryCompliance(INVESTORS.Country.FRANCE, INVESTORS.Compliance.EU);
      await complianceConfigurationService.setCountryCompliance(INVESTORS.Country.GERMANY, INVESTORS.Compliance.EU);

      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, wallet, registryService);
      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_2, wallet2, registryService);

      await registryService.setCountry(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, INVESTORS.Country.GERMANY);
      await registryService.setCountry(INVESTORS.INVESTOR_ID.INVESTOR_ID_2, INVESTORS.Country.FRANCE);

      await dsToken.setCap(1000);
      await dsToken.issueTokens(wallet, 100);
      await time.increase(370 * INVESTORS.Time.DAYS);
      await complianceConfigurationService.setForceFullTransfer(false);
      await complianceConfigurationService.setWorldWideForceFullTransfer(true);

      const res = await complianceService.preTransferCheck(wallet, wallet2, 100);
      expect(res[0]).equal(0);
      expect(res[1]).equal('Valid');
    });

    it('Pre transfer check from nonUs investor to US - should return code 25', async function () {
      const [wallet, wallet2] = await hre.ethers.getSigners();
      const { dsToken, registryService, complianceConfigurationService, complianceService } = await loadFixture(deployDSTokenRegulated);

      await complianceConfigurationService.setAll(
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 150, INVESTORS.Time.YEARS, 0, 0],
        [true, false, false, false, false]
      );

      await complianceConfigurationService.setCountryCompliance(INVESTORS.Country.USA, INVESTORS.Compliance.US);
      await complianceConfigurationService.setCountryCompliance(INVESTORS.Country.FRANCE, INVESTORS.Compliance.EU);

      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, wallet, registryService);
      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_2, wallet2, registryService);

      await registryService.setCountry(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, INVESTORS.Country.FRANCE);
      await registryService.setCountry(INVESTORS.INVESTOR_ID.INVESTOR_ID_2, INVESTORS.Country.USA);

      await dsToken.setCap(1000);
      await dsToken.issueTokens(wallet, 100);

      const res = await complianceService.preTransferCheck(wallet, wallet2, 100);
      expect(res[0]).equal(25);
      expect(res[1]).equal('Flowback');
    });

    it('should not transfer tokens to an investor if japan investor limit is reached', async function () {
      const [wallet, wallet2] = await hre.ethers.getSigners();
      const { dsToken, registryService, complianceConfigurationService, complianceService } = await loadFixture(deployDSTokenRegulated);

      await complianceConfigurationService.setAll(
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 150, INVESTORS.Time.YEARS, 1, 0],
        [true, false, false, false, false]
      );

      await complianceConfigurationService.setCountryCompliance(INVESTORS.Country.JAPAN, INVESTORS.Compliance.JP);

      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, wallet, registryService);
      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_2, wallet2, registryService);

      await registryService.setCountry(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, INVESTORS.Country.JAPAN);
      await registryService.setCountry(INVESTORS.INVESTOR_ID.INVESTOR_ID_2, INVESTORS.Country.JAPAN);

      await dsToken.setCap(1000);
      await dsToken.issueTokens(wallet, 100);

      const res = await complianceService.preTransferCheck(wallet, wallet2, 10);
      expect(res[0]).equal(40);
      expect(res[1]).equal('Max investors in category');
    });

    it('should NOT allow a partial transfer when below minimumHoldingsPerInvestor rule set', async function () {
      const [wallet, wallet2] = await hre.ethers.getSigners();
      const { dsToken, registryService, complianceConfigurationService, complianceService } = await loadFixture(deployDSTokenRegulated);

      await complianceConfigurationService.setAll(
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 150, INVESTORS.Time.YEARS, 1, 0],
        [true, false, false, false, false]
      );

      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, wallet, registryService);
      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_2, wallet2, registryService);

      await registryService.setCountry(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, INVESTORS.Country.JAPAN);
      await registryService.setCountry(INVESTORS.INVESTOR_ID.INVESTOR_ID_2, INVESTORS.Country.JAPAN);

      await complianceConfigurationService.setMinimumHoldingsPerInvestor(50);

      await dsToken.setCap(1000);
      await dsToken.issueTokens(wallet, 100);

      const res = await complianceService.preTransferCheck(wallet, wallet2, 99);
      expect(res[0]).equal(51);
      expect(res[1]).equal('Amount of tokens under min');
    });
  });

  describe('Pre issuance check', function () {
    it('should not issue tokens below the minimum holdings per investor', async function () {
      const [wallet] = await hre.ethers.getSigners();
      const { dsToken, registryService, complianceConfigurationService } = await loadFixture(deployDSTokenRegulated);
      await complianceConfigurationService.setMinimumHoldingsPerInvestor(50);

      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, wallet, registryService);
      await registryService.setCountry(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, INVESTORS.Country.USA);

      await expect(dsToken.issueTokens(wallet, 10)).revertedWith('Amount of tokens under min');
    });

    it('should not issue tokens above the maximum holdings per investor', async function () {
      const [wallet] = await hre.ethers.getSigners();
      const { dsToken, registryService, complianceConfigurationService } = await loadFixture(deployDSTokenRegulated);
      await complianceConfigurationService.setMaximumHoldingsPerInvestor(300);

      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, wallet, registryService);
      await registryService.setCountry(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, INVESTORS.Country.USA);

      await expect(dsToken.issueTokens(wallet, 310)).revertedWith('Amount of tokens above max');
    });

    it('should not issue tokens to a new investor if investor limit is exceeded', async function () {
      const [wallet, wallet2] = await hre.ethers.getSigners();
      const { dsToken, registryService, complianceConfigurationService } = await loadFixture(deployDSTokenRegulated);
      await complianceConfigurationService.setTotalInvestorsLimit(1);

      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, wallet, registryService);
      await registryService.setCountry(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, INVESTORS.Country.USA);
      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_2, wallet2, registryService);
      await registryService.setCountry(INVESTORS.INVESTOR_ID.INVESTOR_ID_2, INVESTORS.Country.USA);

      await dsToken.issueTokens(wallet, 100)
      await expect(dsToken.issueTokens(wallet2, 100)).revertedWith('Max investors in category');
    });

    it('should not issue tokens to a new investor if japan investor limit is exceeded', async function () {
      const [wallet, wallet2] = await hre.ethers.getSigners();
      const { dsToken, registryService, complianceConfigurationService } = await loadFixture(deployDSTokenRegulated);
      await complianceConfigurationService.setJPInvestorsLimit(1);
      await complianceConfigurationService.setCountryCompliance(INVESTORS.Country.JAPAN, INVESTORS.Compliance.JP);

      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, wallet, registryService);
      await registryService.setCountry(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, INVESTORS.Country.JAPAN);
      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_2, wallet2, registryService);
      await registryService.setCountry(INVESTORS.INVESTOR_ID.INVESTOR_ID_2, INVESTORS.Country.JAPAN);

      await dsToken.issueTokens(wallet, 100)
      await expect(dsToken.issueTokens(wallet2, 100)).revertedWith('Max investors in category');
    });

    it('should not issue tokens to a new investor if non accredited limit is exceeded', async function () {
      const [wallet, wallet2] = await hre.ethers.getSigners();
      const { dsToken, registryService, complianceConfigurationService } = await loadFixture(deployDSTokenRegulated);
      await complianceConfigurationService.setNonAccreditedInvestorsLimit(1);

      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, wallet, registryService);
      await registryService.setCountry(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, INVESTORS.Country.FRANCE);
      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_2, wallet2, registryService);
      await registryService.setCountry(INVESTORS.INVESTOR_ID.INVESTOR_ID_2, INVESTORS.Country.GERMANY);

      await dsToken.issueTokens(wallet, 100)
      await expect(dsToken.issueTokens(wallet2, 100)).revertedWith('Max investors in category');
    });

    it('should not issue tokens to a new investor if US investors limit is exceeded', async function () {
      const [wallet, wallet2] = await hre.ethers.getSigners();
      const { dsToken, registryService, complianceConfigurationService } = await loadFixture(deployDSTokenRegulated);
      await complianceConfigurationService.setUSInvestorsLimit(1);
      await complianceConfigurationService.setCountryCompliance(INVESTORS.Country.USA, INVESTORS.Compliance.US);

      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, wallet, registryService);
      await registryService.setCountry(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, INVESTORS.Country.USA);
      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_2, wallet2, registryService);
      await registryService.setCountry(INVESTORS.INVESTOR_ID.INVESTOR_ID_2, INVESTORS.Country.USA);

      await dsToken.issueTokens(wallet, 100)
      await expect(dsToken.issueTokens(wallet2, 100)).revertedWith('Max investors in category');
    });

    it('should not issue tokens to a new investor if US Accredited investors limit is exceeded', async function () {
      const [wallet, wallet2] = await hre.ethers.getSigners();
      const { dsToken, registryService, complianceConfigurationService } = await loadFixture(deployDSTokenRegulated);
      await complianceConfigurationService.setUSAccreditedInvestorsLimit(1);
      await complianceConfigurationService.setCountryCompliance(INVESTORS.Country.USA, INVESTORS.Compliance.US);

      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, wallet, registryService);
      await registryService.setCountry(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, INVESTORS.Country.USA);
      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_2, wallet2, registryService);
      await registryService.setCountry(INVESTORS.INVESTOR_ID.INVESTOR_ID_2, INVESTORS.Country.USA);

      await registryService.setAttribute(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, 2, 1, 0, 'abcde')
      await registryService.setAttribute(INVESTORS.INVESTOR_ID.INVESTOR_ID_2, 2, 1, 0, 'abcde');

      await dsToken.issueTokens(wallet, 100)
      await expect(dsToken.issueTokens(wallet2, 100)).revertedWith('Max investors in category');
    });

    it('should not issue tokens to a new investor if EU Retail limit is exceeded', async function () {
      const [wallet, wallet2] = await hre.ethers.getSigners();
      const { dsToken, registryService, complianceConfigurationService } = await loadFixture(deployDSTokenRegulated);
      await complianceConfigurationService.setEURetailInvestorsLimit(1);
      await complianceConfigurationService.setCountryCompliance(INVESTORS.Country.FRANCE, INVESTORS.Compliance.EU);

      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, wallet, registryService);
      await registryService.setCountry(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, INVESTORS.Country.FRANCE);
      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_2, wallet2, registryService);
      await registryService.setCountry(INVESTORS.INVESTOR_ID.INVESTOR_ID_2, INVESTORS.Country.FRANCE);

      await dsToken.issueTokens(wallet, 100)
      await expect(dsToken.issueTokens(wallet2, 100)).revertedWith('Max investors in category');
    });
  });

  describe('Check whitelisted', function () {
    it('should be false when address is issuer', async function () {
      const [owner, issuer] = await hre.ethers.getSigners();
      const { trustService, complianceService } = await loadFixture(deployDSTokenRegulated);
      await trustService.setRole(issuer, DSConstants.roles.ISSUER);
      expect(await complianceService.checkWhitelisted(issuer)).equal(false);
    });

    it('should be false when address is exchange', async function () {
      const [owner, exchange] = await hre.ethers.getSigners();
      const { trustService, complianceService } = await loadFixture(deployDSTokenRegulated);
      await trustService.setRole(exchange, DSConstants.roles.EXCHANGE);
      expect(await complianceService.checkWhitelisted(exchange)).equal(false);
    });

    it('should be true when address is investor', async function () {
      const [owner, investor] = await hre.ethers.getSigners();
      const { registryService, complianceService } = await loadFixture(deployDSTokenRegulated);
      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, investor, registryService);
      expect(await complianceService.checkWhitelisted(investor)).equal(true);
    });

    it('should be true when address is platform', async function () {
      const [owner, platform] = await hre.ethers.getSigners();
      const { walletManager, complianceService } = await loadFixture(deployDSTokenRegulated);
      await walletManager.addPlatformWallet(platform)
      expect(await complianceService.checkWhitelisted(platform)).equal(true);
    });
  });

  describe('Check on chain cap / authorized securities', function () {
    it('should not allow to issue tokens above the max authorized securities (on chain cap)', async function () {
      const [owner, investor] = await hre.ethers.getSigners();
      const { registryService, complianceConfigurationService, dsToken } = await loadFixture(deployDSTokenRegulated);
      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, investor, registryService);
      await complianceConfigurationService.setAuthorizedSecurities(10);
      await expect(dsToken.issueTokens(investor, 20)).revertedWith('Max authorized securities exceeded');
    });

    it('should allow to issue tokens up to the max authorized securities', async function () {
      const [owner, investor] = await hre.ethers.getSigners();
      const { registryService, complianceConfigurationService, dsToken } = await loadFixture(deployDSTokenRegulated);
      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, investor, registryService);
      await complianceConfigurationService.setAuthorizedSecurities(10);
      await dsToken.issueTokens(investor, 2);
      await dsToken.issueTokens(investor, 4);
      await dsToken.issueTokens(investor, 4);
    });

    it('should allow to issue any amount of tokens if the authorized securities is 0', async function () {
      const [owner, investor] = await hre.ethers.getSigners();
      const { registryService, complianceConfigurationService, dsToken } = await loadFixture(deployDSTokenRegulated);
      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, investor, registryService);
      await complianceConfigurationService.setAuthorizedSecurities(0);
      await dsToken.issueTokens(investor, 200);
      await dsToken.issueTokens(investor, 4000);
      await dsToken.issueTokens(investor, 400);
    });

  });

  describe('Issuance records cleanup', function() {
    const ISSUANCES_COUNTERS_SLOT = 56;
    const issuanceRecords = async (complianceService: any, investorId: string) => {
      const slot = hre.ethers.keccak256(hre.ethers.concat([
        hre.ethers.toUtf8Bytes(investorId),
        hre.ethers.zeroPadValue(hre.ethers.toBeHex(ISSUANCES_COUNTERS_SLOT), 32),
      ]));
      return BigInt(await hre.ethers.provider.getStorage(complianceService, slot));
    };

    it('Should remove expired issuance records, at most 20 per pass', async function() {
      const [investor, investor2] = await hre.ethers.getSigners();
      const { dsToken, registryService, complianceService, complianceConfigurationService } = await loadFixture(deployDSTokenRegulated);
      await complianceConfigurationService.setNonUSLockPeriod(24 * 60 * 60);
      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, investor, registryService);
      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_2, investor2, registryService);

      for (let i = 0; i < 45; i++) {
        await dsToken.issueTokens(investor, 100);
      }
      // nothing has expired yet, so nothing is removed
      expect(await issuanceRecords(complianceService, INVESTORS.INVESTOR_ID.INVESTOR_ID_1)).to.equal(45n);
      expect(await complianceService.getComplianceTransferableTokens(investor, await time.latest(), 24 * 60 * 60)).to.equal(0);

      await time.increase(2 * 24 * 60 * 60);
      expect(await complianceService.getComplianceTransferableTokens(investor, await time.latest(), 24 * 60 * 60)).to.equal(4500);

      // an issuance removes 20 of the 45 expired records and adds the new one
      await dsToken.issueTokens(investor, 100);
      expect(await issuanceRecords(complianceService, INVESTORS.INVESTOR_ID.INVESTOR_ID_1)).to.equal(26n);
      expect(await complianceService.getComplianceTransferableTokens(investor, await time.latest(), 24 * 60 * 60)).to.equal(4500);

      // a transfer removes 20 more; the record that is still locked is skipped and kept
      await dsToken.connect(investor).transfer(investor2, 1000);
      expect(await issuanceRecords(complianceService, INVESTORS.INVESTOR_ID.INVESTOR_ID_1)).to.equal(6n);
      expect(await issuanceRecords(complianceService, INVESTORS.INVESTOR_ID.INVESTOR_ID_2)).to.equal(0n);
      expect(await complianceService.getComplianceTransferableTokens(investor, await time.latest(), 24 * 60 * 60)).to.equal(3500);

      // the remaining expired records go on the next pass; the locked one stays until it expires
      await dsToken.connect(investor).transfer(investor2, 1000);
      expect(await issuanceRecords(complianceService, INVESTORS.INVESTOR_ID.INVESTOR_ID_1)).to.equal(1n);
      expect(await complianceService.getComplianceTransferableTokens(investor, await time.latest(), 24 * 60 * 60)).to.equal(2500);
      await expect(dsToken.connect(investor).transfer(investor2, 2501)).to.be.reverted;

      await time.increase(2 * 24 * 60 * 60);
      await dsToken.connect(investor).transfer(investor2, 2600);
      expect(await issuanceRecords(complianceService, INVESTORS.INVESTOR_ID.INVESTOR_ID_1)).to.equal(0n);
      expect(await dsToken.balanceOf(investor)).to.equal(0);
    });

    it('Should reach expired records that sit behind more than 20 locked ones', async function() {
      const [investor, investor2] = await hre.ethers.getSigners();
      const { dsToken, registryService, complianceService, complianceConfigurationService } = await loadFixture(deployDSTokenRegulated);
      await complianceConfigurationService.setNonUSLockPeriod(24 * 60 * 60);
      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, investor, registryService);
      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_2, investor2, registryService);

      // 30 records that will expire first, then 30 more issued 14 hours later
      for (let i = 0; i < 30; i++) {
        await dsToken.issueTokens(investor, 100);
      }
      await time.increase(14 * 60 * 60);
      for (let i = 0; i < 30; i++) {
        await dsToken.issueTokens(investor, 100);
      }
      expect(await issuanceRecords(complianceService, INVESTORS.INVESTOR_ID.INVESTOR_ID_1)).to.equal(60n);

      // 12 hours later the first 30 have expired and the last 30 are still locked
      await time.increase(12 * 60 * 60);
      expect(await complianceService.getComplianceTransferableTokens(investor, await time.latest(), 24 * 60 * 60)).to.equal(3000);

      // each removal moves a locked record to the front; they are skipped, so every pass still removes 20 expired ones
      await dsToken.connect(investor).transfer(investor2, 1);
      expect(await issuanceRecords(complianceService, INVESTORS.INVESTOR_ID.INVESTOR_ID_1)).to.equal(40n);
      await dsToken.connect(investor).transfer(investor2, 1);
      expect(await issuanceRecords(complianceService, INVESTORS.INVESTOR_ID.INVESTOR_ID_1)).to.equal(30n);

      // only the 30 locked records are left, and they still lock their 3000 tokens
      await dsToken.connect(investor).transfer(investor2, 1);
      expect(await issuanceRecords(complianceService, INVESTORS.INVESTOR_ID.INVESTOR_ID_1)).to.equal(30n);
      expect(await complianceService.getComplianceTransferableTokens(investor, await time.latest(), 24 * 60 * 60)).to.equal(2997);
      await expect(dsToken.connect(investor).transfer(investor2, 2998)).to.be.reverted;
    });

    it('Should keep issuance records that are still locked', async function() {
      const [investor, investor2] = await hre.ethers.getSigners();
      const { dsToken, registryService, complianceService, complianceConfigurationService } = await loadFixture(deployDSTokenRegulated);
      await complianceConfigurationService.setNonUSLockPeriod(24 * 60 * 60);
      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, investor, registryService);
      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_2, investor2, registryService);

      await dsToken.issueTokens(investor, 100);
      await time.increase(2 * 24 * 60 * 60);
      await dsToken.issueTokens(investor, 100);
      await dsToken.issueTokens(investor, 100);

      // the first record expired and was removed by the later issuances; the two recent ones remain and still lock 200
      expect(await issuanceRecords(complianceService, INVESTORS.INVESTOR_ID.INVESTOR_ID_1)).to.equal(2n);
      await expect(dsToken.connect(investor).transfer(investor2, 101)).to.be.reverted;
      await dsToken.connect(investor).transfer(investor2, 100);
      expect(await issuanceRecords(complianceService, INVESTORS.INVESTOR_ID.INVESTOR_ID_1)).to.equal(2n);
    });
  });

  describe('Investor counters', function() {
    it('Should not change the counters on transfers between wallets of the same investor', async function() {
      const [wallet, wallet2] = await hre.ethers.getSigners();
      const { dsToken, registryService, complianceService } = await loadFixture(deployDSTokenRegulated);
      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, wallet, registryService);
      await registryService.addWallet(wallet2, INVESTORS.INVESTOR_ID.INVESTOR_ID_1);

      await dsToken.issueTokens(wallet, 100);
      expect(await complianceService.getTotalInvestorsCount()).equal(1);
      await dsToken.transfer(wallet2, 100);
      expect(await complianceService.getTotalInvestorsCount()).equal(1);
      await dsToken.connect(wallet2).transfer(wallet, 100);
      expect(await complianceService.getTotalInvestorsCount()).equal(1);
    });

    it('Should not inflate the counters when two investors pass their whole balance back and forth', async function() {
      const [wallet, wallet2] = await hre.ethers.getSigners();
      const { dsToken, registryService, complianceService, complianceConfigurationService } = await loadFixture(deployDSTokenRegulated);
      await complianceConfigurationService.setCountryCompliance(INVESTORS.Country.USA, INVESTORS.Compliance.US);
      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, wallet, registryService);
      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_2, wallet2, registryService);
      for (const id of [INVESTORS.INVESTOR_ID.INVESTOR_ID_1, INVESTORS.INVESTOR_ID.INVESTOR_ID_2]) {
        await registryService.setCountry(id, INVESTORS.Country.USA);
        await registryService.setAttribute(id, 2, 1, 0, ''); // accredited
      }

      await dsToken.issueTokens(wallet, 2);
      await time.increase(2 * 365 * 24 * 60 * 60);
      for (let i = 0; i < 5; i++) {
        await dsToken.transfer(wallet2, 2);
        await dsToken.connect(wallet2).transfer(wallet, 2);
      }

      expect(await complianceService.getTotalInvestorsCount()).equal(1);
      expect(await complianceService.getUSInvestorsCount()).equal(1);
      expect(await complianceService.getAccreditedInvestorsCount()).equal(1);
      expect(await complianceService.getUSAccreditedInvestorsCount()).equal(1);
    });

    it('Should move the country counters when the country of a holder changes', async function() {
      const [wallet] = await hre.ethers.getSigners();
      const { dsToken, registryService, complianceService, complianceConfigurationService } = await loadFixture(deployDSTokenRegulated);
      await complianceConfigurationService.setCountryCompliance(INVESTORS.Country.USA, INVESTORS.Compliance.US);
      await complianceConfigurationService.setCountryCompliance(INVESTORS.Country.JAPAN, INVESTORS.Compliance.JP);
      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, wallet, registryService);
      await registryService.setCountry(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, INVESTORS.Country.USA);
      await dsToken.issueTokens(wallet, 100);

      expect(await complianceService.getUSInvestorsCount()).equal(1);
      expect(await complianceService.getJPInvestorsCount()).equal(0);

      await registryService.setCountry(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, INVESTORS.Country.JAPAN);
      expect(await complianceService.getUSInvestorsCount()).equal(0);
      expect(await complianceService.getJPInvestorsCount()).equal(1);
      expect(await complianceService.getTotalInvestorsCount()).equal(1);
    });
  });

  describe('Platform wallets and the investor caps', function() {
    it('Should allow issuing to a platform wallet when the total investors limit is reached', async function() {
      const [investor, platform] = await hre.ethers.getSigners();
      const { dsToken, registryService, complianceService, complianceConfigurationService, walletManager } = await loadFixture(deployDSTokenRegulated);
      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, investor, registryService);
      await walletManager.addPlatformWallet(platform);
      await dsToken.issueTokens(investor, 100);
      await complianceConfigurationService.setTotalInvestorsLimit(1);
      expect(await complianceService.getTotalInvestorsCount()).equal(1);

      await dsToken.issueTokens(platform, 100);
      expect(await dsToken.balanceOf(platform)).equal(100);
      expect(await complianceService.getTotalInvestorsCount()).equal(1);
    });

    it('Should apply the total investors limit to a platform wallet sending its whole balance to a new investor', async function() {
      const [investor, platform, investor2] = await hre.ethers.getSigners();
      const { dsToken, registryService, complianceConfigurationService, walletManager } = await loadFixture(deployDSTokenRegulated);
      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, investor, registryService);
      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_2, investor2, registryService);
      await walletManager.addPlatformWallet(platform);
      await dsToken.issueTokens(investor, 100);
      await dsToken.issueTokens(platform, 100);
      await complianceConfigurationService.setTotalInvestorsLimit(1);

      await expect(dsToken.connect(platform).transfer(investor2, 100)).to.be.revertedWith('Max investors in category');
      // an existing holder is not a new investor, so the platform wallet can still send to it
      await dsToken.connect(platform).transfer(investor, 100);
      expect(await dsToken.balanceOf(investor)).equal(200);
    });
  });

  describe('Issuance: accreditation and regional minimum holdings', function() {
    it('Should reject issuance to a non accredited investor when forceAccredited is set', async function() {
      const [investor, platform] = await hre.ethers.getSigners();
      const { dsToken, registryService, complianceConfigurationService, walletManager } = await loadFixture(deployDSTokenRegulated);
      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, investor, registryService);
      await walletManager.addPlatformWallet(platform);
      await complianceConfigurationService.setForceAccredited(true);

      await expect(dsToken.issueTokens(investor, 100)).to.be.revertedWith('Only accredited');

      await registryService.setAttribute(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, 2, 1, 0, ''); // accredited
      await dsToken.issueTokens(investor, 100);
      expect(await dsToken.balanceOf(investor)).equal(100);

      // a platform wallet is not an investor and is not subject to the accreditation rule
      await dsToken.issueTokens(platform, 100);
      expect(await dsToken.balanceOf(platform)).equal(100);
    });

    it('Should reject issuance to a non accredited US investor when forceAccreditedUS is set', async function() {
      const [usInvestor, otherInvestor] = await hre.ethers.getSigners();
      const { dsToken, registryService, complianceConfigurationService } = await loadFixture(deployDSTokenRegulated);
      await complianceConfigurationService.setCountryCompliance(INVESTORS.Country.USA, INVESTORS.Compliance.US);
      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, usInvestor, registryService);
      await registryService.setCountry(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, INVESTORS.Country.USA);
      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_2, otherInvestor, registryService);
      await registryService.setCountry(INVESTORS.INVESTOR_ID.INVESTOR_ID_2, INVESTORS.Country.ISRAEL);
      await complianceConfigurationService.setForceAccreditedUS(true);

      await expect(dsToken.issueTokens(usInvestor, 100)).to.be.revertedWith('Only us accredited');
      // the US rule does not apply to an investor of another region
      await dsToken.issueTokens(otherInvestor, 100);

      await registryService.setAttribute(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, 2, 1, 0, ''); // accredited
      await dsToken.issueTokens(usInvestor, 100);
      expect(await dsToken.balanceOf(usInvestor)).equal(100);
    });

    it('Should enforce the US and EU minimum holdings on issuance', async function() {
      const [usInvestor, euInvestor] = await hre.ethers.getSigners();
      const { dsToken, registryService, complianceConfigurationService } = await loadFixture(deployDSTokenRegulated);
      await complianceConfigurationService.setCountryCompliance(INVESTORS.Country.USA, INVESTORS.Compliance.US);
      await complianceConfigurationService.setCountryCompliance(INVESTORS.Country.FRANCE, INVESTORS.Compliance.EU);
      await complianceConfigurationService.setEURetailInvestorsLimit(10);
      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, usInvestor, registryService);
      await registryService.setCountry(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, INVESTORS.Country.USA);
      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_2, euInvestor, registryService);
      await registryService.setCountry(INVESTORS.INVESTOR_ID.INVESTOR_ID_2, INVESTORS.Country.FRANCE);
      await complianceConfigurationService.setMinUSTokens(100);
      await complianceConfigurationService.setMinEUTokens(200);

      await expect(dsToken.issueTokens(usInvestor, 99)).to.be.revertedWith('Amount of tokens under min');
      await dsToken.issueTokens(usInvestor, 100);
      await expect(dsToken.issueTokens(euInvestor, 199)).to.be.revertedWith('Amount of tokens under min');
      await dsToken.issueTokens(euInvestor, 200);
      // once the investor is above the minimum, a small issuance is accepted
      await dsToken.issueTokens(usInvestor, 1);
      expect(await dsToken.balanceOf(usInvestor)).equal(101);
    });
  });

  describe('EU retail investors limit on transfers', function() {
    it('Should apply the limit when a qualified investor sends its whole balance to a new retail investor of the same country', async function() {
      const [retail, qualified, newRetail] = await hre.ethers.getSigners();
      const { dsToken, registryService, complianceService, complianceConfigurationService } = await loadFixture(deployDSTokenRegulated);
      await complianceConfigurationService.setCountryCompliance(INVESTORS.Country.FRANCE, INVESTORS.Compliance.EU);
      await complianceConfigurationService.setEURetailInvestorsLimit(1);
      const ids = [INVESTORS.INVESTOR_ID.INVESTOR_ID_1, INVESTORS.INVESTOR_ID.INVESTOR_ID_2, 'eu-retail-new'];
      const wallets = [retail, qualified, newRetail];
      for (let i = 0; i < 3; i++) {
        await registerInvestor(ids[i], wallets[i], registryService);
        await registryService.setCountry(ids[i], INVESTORS.Country.FRANCE);
      }
      await registryService.setAttribute(ids[1], 4, 1, 0, ''); // qualified
      await dsToken.issueTokens(qualified, 100);
      await dsToken.issueTokens(retail, 100);
      await time.increase(2 * 365 * 24 * 60 * 60);
      expect(await complianceService.getEURetailInvestorsCount(INVESTORS.Country.FRANCE)).equal(1);

      // a qualified sender does not free a retail slot, so the limit applies even on a whole-balance transfer
      await expect(dsToken.connect(qualified).transfer(newRetail, 100)).to.be.revertedWith('Max investors in category');

      // a retail sender leaving with its whole balance frees its slot for the new retail investor
      await dsToken.connect(retail).transfer(newRetail, 100);
      expect(await complianceService.getEURetailInvestorsCount(INVESTORS.Country.FRANCE)).equal(1);
    });
  });

  describe('Investor locks and platform wallets', function() {
    it('Should not let a fully locked investor transfer to a platform wallet or between its own wallets', async function() {
      const [wallet, wallet2, platform] = await hre.ethers.getSigners();
      const { dsToken, registryService, lockManager, walletManager } = await loadFixture(deployDSTokenRegulated);
      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, wallet, registryService);
      await registryService.addWallet(wallet2, INVESTORS.INVESTOR_ID.INVESTOR_ID_1);
      await walletManager.addPlatformWallet(platform);
      await dsToken.issueTokens(wallet, 100);

      await lockManager.lockInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_1);
      await expect(dsToken.transfer(platform, 10)).to.be.revertedWith('Tokens locked');
      await expect(dsToken.transfer(wallet2, 10)).to.be.revertedWith('Tokens locked');

      await lockManager.unlockInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_1);
      await dsToken.transfer(platform, 10);
      await dsToken.transfer(wallet2, 10);
      expect(await dsToken.balanceOf(platform)).equal(10);
      expect(await dsToken.balanceOf(wallet2)).equal(10);
    });

    it('Should apply a partial lock to transfers to a platform wallet but not between wallets of the same investor', async function() {
      const [wallet, wallet2, platform] = await hre.ethers.getSigners();
      const { dsToken, registryService, lockManager, walletManager } = await loadFixture(deployDSTokenRegulated);
      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, wallet, registryService);
      await registryService.addWallet(wallet2, INVESTORS.INVESTOR_ID.INVESTOR_ID_1);
      await walletManager.addPlatformWallet(platform);
      await dsToken.issueTokens(wallet, 100);
      await lockManager.addManualLockRecord(wallet, 80, 'test', (await time.latest()) + 365 * 24 * 60 * 60);

      await expect(dsToken.transfer(platform, 21)).to.be.revertedWith('Tokens locked');
      await dsToken.transfer(platform, 20);
      // moving tokens between wallets of the same investor is not limited by the partial lock
      await dsToken.transfer(wallet2, 80);
      expect(await dsToken.balanceOf(wallet2)).equal(80);
    });

    it('Should not apply investor locks to a platform wallet sender', async function() {
      const [wallet, platform] = await hre.ethers.getSigners();
      const { dsToken, registryService, walletManager } = await loadFixture(deployDSTokenRegulated);
      await registerInvestor(INVESTORS.INVESTOR_ID.INVESTOR_ID_1, wallet, registryService);
      await walletManager.addPlatformWallet(platform);
      await dsToken.issueTokens(platform, 100);

      await dsToken.connect(platform).transfer(wallet, 100);
      expect(await dsToken.balanceOf(wallet)).equal(100);
    });
  });
});
