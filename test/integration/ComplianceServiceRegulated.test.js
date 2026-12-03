const { expectRevert } = require('@openzeppelin/test-helpers');
const latestTime = require('../utils/latestTime');
const snapshotsHelper = require('../utils/snapshots');
const increaseTime = require('../utils/increaseTime').increaseTime;
const deployContracts = require('../utils').deployContracts;
const roles = require('../../utils/globals').roles;
const complianceType = require('../../utils/globals').complianceType;
const lockManagerType = require('../../utils/globals').lockManagerType;
const fixtures = require('../fixtures');
const investorId = fixtures.InvestorId;
const country = fixtures.Country;
const compliance = fixtures.Compliance;
const time = fixtures.Time;

const ownerExchangeWallet = '0x7d5355f140535DaC6B63101A77d0a7a5D1354f8F';
const newExchangeWallet = '0xF0478208FCb2559922c70642BF5ea8547CE28441';

contract('ComplianceServiceRegulated', function ([
  owner,
  wallet,
  wallet1,
  issuerWallet,
  noneWallet1,
  noneWallet2,
  platformWallet,
  omnibusWallet,
  walletForPausedToken,
  omnibusTBEWallet,
]) {
  before(async function () {
    await deployContracts(
      this,
      artifacts,
      complianceType.NORMAL,
      lockManagerType.INVESTOR,
      [omnibusWallet],
      false,
      omnibusTBEWallet,
    );
    await this.trustService.setRole(issuerWallet, roles.ISSUER);
    await this.walletManager.addIssuerWallet(issuerWallet);
    await this.complianceConfiguration.setCountryCompliance(
      country.USA,
      compliance.US,
    );
    await this.complianceConfiguration.setCountryCompliance(
      country.FRANCE,
      compliance.EU,
    );
    await this.complianceConfiguration.setCountryCompliance(
      country.JAPAN,
      compliance.JP,
    );
    await this.complianceConfiguration.setAll(
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 150, time.YEARS, 0, 0],
      [true, false, false, false, false],
    );
  });

  beforeEach(async function () {
    snapshot = await snapshotsHelper.takeSnapshot();
    snapshotId = snapshot.result;
  });

  afterEach(async function () {
    await snapshotsHelper.revertToSnapshot(snapshotId);
  });

  describe('Validate issuance(recordIssuance):', function () {
    it('Should revert due to not token call', async function () {
      await this.token.setCap(1000);
      await expectRevert.unspecified(
        this.complianceService.validateIssuance(wallet, 100, await latestTime()),
      );
    });

    it('Should issue tokens', async function () {
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_1,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_1,
      );
      await this.registryService.addWallet(
        wallet,
        investorId.GENERAL_INVESTOR_ID_1,
      );
      await this.token.setCap(1000);
      await this.token.issueTokens(wallet, 100);
      assert.equal(await this.token.balanceOf(wallet), 100);
    });

    it('Should issue tokens even when the token is paused', async function () {
      await this.token.pause();
      await this.registryService.registerInvestor(
        investorId.INVESTOR_TO_BE_ISSUED_WHEN_PAUSED,
        investorId.INVESTOR_TO_BE_ISSUED_WHEN_PAUSED,
      );
      await this.registryService.addWallet(
        walletForPausedToken,
        investorId.INVESTOR_TO_BE_ISSUED_WHEN_PAUSED,
      );
      assert.equal(await this.token.balanceOf(walletForPausedToken), 0);
      await this.token.issueTokens(walletForPausedToken, 1);
      assert.equal(await this.token.balanceOf(walletForPausedToken), 1);
      await this.token.unpause();
    });

    it('Should be able to reallocate tokens FROM omnibus wallet even when the token is paused', async function () {
      await this.token.pause();
      await this.registryService.registerInvestor(
        investorId.INVESTOR_TO_BE_ISSUED_WHEN_PAUSED,
        investorId.INVESTOR_TO_BE_ISSUED_WHEN_PAUSED,
      );
      await this.registryService.addWallet(
        walletForPausedToken,
        investorId.INVESTOR_TO_BE_ISSUED_WHEN_PAUSED,
      );
      assert.equal(await this.token.balanceOf(walletForPausedToken), 0);
      await this.token.issueTokens(omnibusTBEWallet, 100);
      assert.equal(await this.token.balanceOf(omnibusTBEWallet), 100);
      await this.omnibusTBEController
        .bulkTransfer([walletForPausedToken], ['40']);
      assert.equal(await this.token.balanceOf(walletForPausedToken), 40);
      assert.equal(await this.token.balanceOf(omnibusTBEWallet), 60);
      await this.token.unpause();
    });
  });

  describe('Validate(recordTransfer)', function () {
    it('Should revert due to Wallet Not In Registry Service when destination is special issuer wallet', async function () {
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_1,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_1,
      );
      await this.registryService.addWallet(
        wallet,
        investorId.GENERAL_INVESTOR_ID_1,
      );
      await this.token.setCap(1000);
      await this.token.issueTokens(wallet, 100);
      assert.equal(await this.token.balanceOf(wallet), 100);
      await expectRevert.unspecified(this.token.transfer(issuerWallet, 100, { from: wallet }));
    });

    it('Should revert due to Wallet Not In Registry Service when destination is special exchange wallet', async function () {
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_1,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_1,
      );
      await this.registryService.addWallet(
        wallet,
        investorId.GENERAL_INVESTOR_ID_1,
      );
      await this.trustService.setRole(ownerExchangeWallet, roles.EXCHANGE);
      await this.walletManager.addExchangeWallet(newExchangeWallet, ownerExchangeWallet);

      await this.token.setCap(1000);
      await this.token.issueTokens(wallet, 100);
      assert.equal(await this.token.balanceOf(wallet), 100);
      await expectRevert.unspecified(this.token.transfer(newExchangeWallet, 100, { from: wallet }));
    });

    it('Should revert due to Wallet Not In Registry Service', async function () {
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_1,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_1,
      );
      await this.registryService.addWallet(
        wallet,
        investorId.GENERAL_INVESTOR_ID_1,
      );
      await this.token.setCap(1000);
      await this.token.issueTokens(wallet, 100);
      assert.equal(await this.token.balanceOf(wallet), 100);
      await expectRevert.unspecified(this.token.transfer(noneWallet1, 100, { from: wallet }));
    });

    it('Should revert due to Wallet has not enough tokens', async function () {
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_1,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_1,
      );
      await this.registryService.addWallet(
        wallet,
        investorId.GENERAL_INVESTOR_ID_1,
      );
      assert.equal(await this.token.balanceOf(wallet), 0);
      await expectRevert.unspecified(this.token.transfer(wallet, 100, { from: wallet }));
    });

    it('Should revert due to Wallet has not enough tokens even if its Omnibus', async function () {
      assert.equal(await this.token.balanceOf(omnibusTBEWallet), 0);
      await expectRevert.unspecified(this.token.transfer(wallet, 100, { from: omnibusTBEWallet }));
    });

    it('Pre transfer check with tokens locked', async function () {
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_1,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_1,
      );
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_2,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_2,
      );
      await this.registryService.addWallet(
        wallet,
        investorId.GENERAL_INVESTOR_ID_1,
      );
      await this.registryService.addWallet(
        owner,
        investorId.GENERAL_INVESTOR_ID_2,
      );
      await this.token.setCap(1000);
      await this.token.issueTokens(wallet, 100);
      await this.lockManager.addManualLockRecord(
        wallet,
        95,
        'Test',
        (await latestTime()) + 1000,
      );
      await expectRevert.unspecified(this.token.transfer(owner, 100, { from: wallet }));
    });

    it('Should decrease total investors value when an investor transfers its whole balance to an existing holder', async function () {
      assert.equal(
        (await this.complianceService.getTotalInvestorsCount()).toNumber(),
        0,
      );
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_1,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_1,
      );
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_2,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_2,
      );
      await this.registryService.addWallet(
        wallet,
        investorId.GENERAL_INVESTOR_ID_1,
      );
      await this.registryService.addWallet(
        noneWallet1,
        investorId.GENERAL_INVESTOR_ID_2,
      );
      await this.token.setCap(1000);
      await this.token.issueTokens(wallet, 100, { gas: 2e6 });
      await this.token.issueTokens(noneWallet1, 100, { gas: 2e6 });
      assert.equal(
        await this.registryService.getInvestor(wallet),
        investorId.GENERAL_INVESTOR_ID_1,
      );
      assert.equal(
        await this.registryService.getInvestor(noneWallet1),
        investorId.GENERAL_INVESTOR_ID_2,
      );
      assert.equal(
        (await this.complianceService.getTotalInvestorsCount()).toNumber(),
        2,
      );

      assert.equal(await this.token.balanceOf(wallet), 100);
      await this.token.transfer(noneWallet1, 100, { from: wallet });
      assert.equal(await this.token.balanceOf(wallet), 0);

      assert.equal(
        (await this.complianceService.getTotalInvestorsCount()).toNumber(),
        1,
      );
    });

    it('Should increase total investors value when transfer tokens', async function () {
      assert.equal(
        (await this.complianceService.getTotalInvestorsCount()).toNumber(),
        0,
      );
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_1,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_1,
      );
      await this.registryService.addWallet(
        wallet,
        investorId.GENERAL_INVESTOR_ID_1,
      );
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_2,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_2,
      );
      await this.registryService.addWallet(
        noneWallet1,
        investorId.GENERAL_INVESTOR_ID_2,
      );
      await this.token.setCap(1000);
      await this.token.issueTokens(wallet, 100, { gas: 4e6 });
      assert.equal(
        await this.registryService.getInvestor(wallet),
        investorId.GENERAL_INVESTOR_ID_1,
      );
      assert.equal(
        await this.registryService.getInvestor(noneWallet1),
        investorId.GENERAL_INVESTOR_ID_2,
      );
      assert.equal(await this.token.balanceOf(wallet), 100);
      assert.equal(
        (await this.complianceService.getTotalInvestorsCount()).toNumber(),
        1,
      );
      await this.token.transfer(noneWallet1, 50, { from: wallet });
      assert.equal(await this.token.balanceOf(wallet), 50);
      assert.equal(await this.token.balanceOf(noneWallet1), 50);
      assert.equal(
        (await this.complianceService.getTotalInvestorsCount()).toNumber(),
        2,
      );
    });

    it('Should not be able to transfer tokens because of 1 year lock for US investors', async function () {
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_1,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_1,
      );
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_2,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_2,
      );
      await this.registryService.setCountry(
        investorId.GENERAL_INVESTOR_ID_1,
        country.USA,
      );
      await this.registryService.setCountry(
        investorId.GENERAL_INVESTOR_ID_2,
        country.USA,
      );
      await this.registryService.addWallet(
        wallet,
        investorId.GENERAL_INVESTOR_ID_1,
      );
      await this.registryService.addWallet(
        owner,
        investorId.GENERAL_INVESTOR_ID_2,
      );
      await this.token.setCap(1000);
      await this.token.issueTokens(wallet, 100);
      assert.equal(await this.token.balanceOf(wallet), 100);
      await expectRevert.unspecified(
        this.token.transfer(owner, 100, { from: wallet, gas: 5e6 }),
      );
    });

    it('Should not be able to transfer tokens because of 1 year lock for US investors', async function () {
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_1,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_1,
      );
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_2,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_2,
      );
      await this.registryService.setCountry(
        investorId.GENERAL_INVESTOR_ID_1,
        country.FRANCE,
      );
      await this.registryService.setCountry(
        investorId.GENERAL_INVESTOR_ID_2,
        country.USA,
      );
      await this.registryService.addWallet(
        wallet,
        investorId.GENERAL_INVESTOR_ID_1,
      );
      await this.registryService.addWallet(
        owner,
        investorId.GENERAL_INVESTOR_ID_2,
      );
      await this.token.setCap(1000);
      await this.token.issueTokens(wallet, 100);
      assert.equal(await this.token.balanceOf(wallet), 100);
      await expectRevert.unspecified(
        this.token.transfer(owner, 100, { from: wallet, gas: 5e6 }),
      );
    });

    it('Should not be able to transfer tokens due to full transfer enabled', async function () {
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_1,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_1,
      );
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_2,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_2,
      );
      await this.registryService.setCountry(
        investorId.GENERAL_INVESTOR_ID_1,
        country.USA,
      );
      await this.registryService.setCountry(
        investorId.GENERAL_INVESTOR_ID_2,
        country.USA,
      );
      await this.registryService.addWallet(
        wallet,
        investorId.GENERAL_INVESTOR_ID_1,
      );
      await this.registryService.addWallet(
        owner,
        investorId.GENERAL_INVESTOR_ID_2,
      );
      await this.token.setCap(1000);
      await this.token.issueTokens(wallet, 100);
      assert.equal(await this.token.balanceOf(wallet), 100);
      await increaseTime(370 * time.DAYS);
      await expectRevert.unspecified(
        this.token.transfer(owner, 50, { from: wallet, gas: 5e6 }),
      );
    });

    it('Should be able to transfer tokens before 1 year for platform account', async function () {
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_1,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_1,
      );
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_2,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_2,
      );
      await this.registryService.setCountry(
        investorId.GENERAL_INVESTOR_ID_1,
        country.USA,
      );
      await this.registryService.setCountry(
        investorId.GENERAL_INVESTOR_ID_2,
        country.USA,
      );
      await this.registryService.addWallet(
        wallet,
        investorId.GENERAL_INVESTOR_ID_1,
      );
      await this.registryService.addWallet(
        owner,
        investorId.GENERAL_INVESTOR_ID_2,
      );
      await this.walletManager.addPlatformWallet(platformWallet);
      await this.token.setCap(1000);
      await this.token.issueTokens(wallet, 100);
      assert.equal(await this.token.balanceOf(wallet), 100);
      await this.token.transfer(platformWallet, 100, {
        from: wallet,
        gas: 5e6,
      });
    });

    it('Should prevent chinese investors', async function () {
      await this.complianceConfiguration.setCountryCompliance(
        country.CHINA,
        compliance.FORBIDDEN,
      );
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_1,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_1,
      );
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_2,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_2,
      );
      await this.registryService.setCountry(
        investorId.GENERAL_INVESTOR_ID_1,
        country.USA,
      );
      await this.registryService.setCountry(
        investorId.GENERAL_INVESTOR_ID_2,
        country.CHINA,
      );
      await this.registryService.addWallet(
        wallet,
        investorId.GENERAL_INVESTOR_ID_1,
      );
      await this.registryService.addWallet(
        wallet1,
        investorId.GENERAL_INVESTOR_ID_2,
      );
      await this.token.setCap(1000);
      await this.token.issueTokens(wallet, 100);
      assert.equal(await this.token.balanceOf(wallet), 100);
      await expectRevert.unspecified(
        this.token.transfer(wallet1, 50, { from: wallet, gas: 5e6 }),
      );
    });

    it('Should transfer tokens', async function () {
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_1,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_1,
      );
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_2,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_2,
      );
      await this.registryService.setCountry(
        investorId.GENERAL_INVESTOR_ID_1,
        country.USA,
      );
      await this.registryService.setCountry(
        investorId.GENERAL_INVESTOR_ID_2,
        country.USA,
      );
      await this.registryService.addWallet(
        wallet,
        investorId.GENERAL_INVESTOR_ID_1,
      );
      await this.registryService.addWallet(
        owner,
        investorId.GENERAL_INVESTOR_ID_2,
      );
      await this.token.setCap(1000);
      await this.token.issueTokens(wallet, 100);
      assert.equal(await this.token.balanceOf(wallet), 100);
      await increaseTime(370 * time.DAYS);
      await this.token.transfer(owner, 100, { from: wallet, gas: 5e6 });
      assert.equal(await this.token.balanceOf(wallet), 0);
    });

    it('Should transfer tokens from investor to platform special wallet', async function () {
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_1,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_1,
      );
      await this.registryService.setCountry(
        investorId.GENERAL_INVESTOR_ID_1,
        country.USA,
      );
      await this.registryService.addWallet(
        wallet,
        investorId.GENERAL_INVESTOR_ID_1,
      );
      await this.walletManager.addPlatformWallet(platformWallet);

      await this.token.setCap(1000);
      await this.token.issueTokens(wallet, 100);
      assert.equal(await this.token.balanceOf(wallet), 100);
      await increaseTime(370 * time.DAYS);
      await this.token.transfer(platformWallet, 100, { from: wallet, gas: 5e6 });
      assert.equal(await this.token.balanceOf(wallet), 0);
      assert.equal(await this.token.balanceOf(platformWallet), 100);
    });
  });

  describe('Validate burn', function () {
    it('Should revert due to trying burn tokens for account with NONE permissions', async function () {
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_1,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_1,
      );
      await this.registryService.addWallet(
        wallet,
        investorId.GENERAL_INVESTOR_ID_1,
      );
      await this.token.setCap(1000);
      await this.token.issueTokens(wallet, 100);
      assert.equal(await this.token.balanceOf(wallet), 100);
      await expectRevert.unspecified(this.token.burn(wallet, 100, 'Test', { from: wallet }));
    });

    it('Should decrease total investors value when the whole balance is burned', async function () {
      assert.equal(
        (await this.complianceService.getTotalInvestorsCount()).toNumber(),
        0,
      );
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_1,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_1,
      );
      await this.registryService.addWallet(
        wallet,
        investorId.GENERAL_INVESTOR_ID_1,
      );
      await this.token.setCap(1000);
      await this.token.issueTokens(wallet, 100, { gas: 2e6 });
      assert.equal(
        await this.registryService.getInvestor(wallet),
        investorId.GENERAL_INVESTOR_ID_1,
      );
      assert.equal(
        (await this.complianceService.getTotalInvestorsCount()).toNumber(),
        1,
      );

      assert.equal(await this.token.balanceOf(wallet), 100);
      await this.token.burn(wallet, 100, 'Test');
      assert.equal(await this.token.balanceOf(wallet), 0);

      assert.equal(
        (await this.complianceService.getTotalInvestorsCount()).toNumber(),
        0,
      );
    });

    it('Should burn tokens', async function () {
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_1,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_1,
      );
      await this.registryService.addWallet(
        wallet,
        investorId.GENERAL_INVESTOR_ID_1,
      );
      await this.token.setCap(1000);
      await this.token.issueTokens(wallet, 100);
      assert.equal(await this.token.balanceOf(wallet), 100);
      await this.token.burn(wallet, 100, 'Test');
      assert.equal(await this.token.balanceOf(wallet), 0);
    });
  });

  describe('Validate seize', function () {
    it('Should revert due to trying seize tokens for account with NONE permissions', async function () {
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_1,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_1,
      );
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_2,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_2,
      );
      await this.registryService.addWallet(
        wallet,
        investorId.GENERAL_INVESTOR_ID_1,
      );
      await this.registryService.addWallet(
        owner,
        investorId.GENERAL_INVESTOR_ID_2,
      );
      await this.token.setCap(1000);
      await this.token.issueTokens(owner, 100);
      assert.equal(await this.token.balanceOf(owner), 100);
      const role = await this.trustService.getRole(issuerWallet);
      assert.equal(role.words[0], roles.ISSUER);
      await expectRevert.unspecified(this.token.seize(owner, wallet, 100, 'Test'));
    });

    it('Should decrease total investors value when the whole balance is seized', async function () {
      assert.equal(
        (await this.complianceService.getTotalInvestorsCount()).toNumber(),
        0,
      );
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_1,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_1,
      );
      await this.registryService.addWallet(
        wallet,
        investorId.GENERAL_INVESTOR_ID_1,
      );
      await this.token.setCap(1000);
      await this.token.issueTokens(wallet, 100);
      assert.equal(
        await this.registryService.getInvestor(wallet),
        investorId.GENERAL_INVESTOR_ID_1,
      );
      assert.equal(
        (await this.complianceService.getTotalInvestorsCount()).toNumber(),
        1,
      );

      assert.equal(await this.token.balanceOf(wallet), 100);
      await this.token.seize(wallet, issuerWallet, 100, 'Test');
      assert.equal(await this.token.balanceOf(wallet), 0);

      assert.equal(
        (await this.complianceService.getTotalInvestorsCount()).toNumber(),
        0,
      );
    });

    it('Should seize tokens', async function () {
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_1,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_1,
      );
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_2,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_2,
      );
      await this.registryService.addWallet(
        owner,
        investorId.GENERAL_INVESTOR_ID_2,
      );
      await this.token.setCap(1000);
      await this.token.issueTokens(owner, 100);
      assert.equal(await this.token.balanceOf(owner), 100);
      const role = await this.trustService.getRole(issuerWallet);
      assert.equal(role.words[0], roles.ISSUER);
      await this.token.seize(owner, issuerWallet, 100, 'Test');
    });
  });

  describe('Pre transfer check', function () {
    it('Pre transfer check with paused', async function () {
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_1,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_1,
      );
      await this.registryService.addWallet(
        owner,
        investorId.GENERAL_INVESTOR_ID_1,
      );
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_2,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_2,
      );
      await this.registryService.addWallet(
        wallet,
        investorId.GENERAL_INVESTOR_ID_2,
      );
      await this.token.setCap(1000);
      await this.token.issueTokens(owner, 100, { gas: 2e6 });
      await this.token.pause();
      const res = await this.complianceService.preTransferCheck(
        owner,
        wallet,
        10,
      );
      assert.equal(10, res[0].toNumber());
      assert.equal('Token paused', res[1]);
    });

    it('Pre transfer check with not enough tokens', async function () {
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_1,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_1,
      );
      await this.registryService.addWallet(
        owner,
        investorId.GENERAL_INVESTOR_ID_1,
      );
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_2,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_2,
      );
      await this.registryService.addWallet(
        wallet,
        investorId.GENERAL_INVESTOR_ID_1,
      );
      await this.token.setCap(1000);
      await this.token.issueTokens(owner, 100);
      const res = await this.complianceService.preTransferCheck(
        wallet,
        owner,
        10,
      );
      assert.equal(15, res[0].toNumber());
      assert.equal('Not enough tokens', res[1]);
    });

    it('Pre transfer check when transfer myself', async function () {
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_1,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_1,
      );
      await this.registryService.addWallet(
        noneWallet1,
        investorId.GENERAL_INVESTOR_ID_1,
      );
      await this.token.setCap(1000);
      await this.token.issueTokens(noneWallet1, 100);
      const res = await this.complianceService.preTransferCheck(
        noneWallet1,
        noneWallet1,
        10,
      );
      assert.equal(0, res[0].toNumber());
      assert.equal('Valid', res[1]);
    });

    it('Pre transfer check when transfer to platform special wallet', async function () {
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_1,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_1,
      );
      await this.registryService.addWallet(
        noneWallet1,
        investorId.GENERAL_INVESTOR_ID_1,
      );
      await this.token.setCap(1000);
      await this.token.issueTokens(noneWallet1, 100);
      await this.walletManager.addPlatformWallet(platformWallet);
      const res = await this.complianceService.preTransferCheck(
        noneWallet1,
        platformWallet,
        10,
      );
      assert.equal(0, res[0].toNumber());
      assert.equal('Valid', res[1]);
    });

    it('Pre transfer check when transfer to issuer special wallet', async function () {
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_1,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_1,
      );
      await this.registryService.addWallet(
        noneWallet1,
        investorId.GENERAL_INVESTOR_ID_1,
      );
      await this.token.setCap(1000);
      await this.token.issueTokens(noneWallet1, 100);
      const res = await this.complianceService.preTransferCheck(
        noneWallet1,
        issuerWallet,
        10,
      );
      assert.equal(20, res[0].toNumber());
      assert.equal('Wallet not in registry service', res[1]);
    });

    it('Pre transfer check when transfer to exchange special wallet', async function () {
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_1,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_1,
      );
      await this.registryService.addWallet(
        noneWallet1,
        investorId.GENERAL_INVESTOR_ID_1,
      );
      await this.token.setCap(1000);
      await this.token.issueTokens(noneWallet1, 100);

      await this.trustService.setRole(ownerExchangeWallet, roles.EXCHANGE);
      await this.walletManager.addExchangeWallet(newExchangeWallet, ownerExchangeWallet);

      const res = await this.complianceService.preTransferCheck(
        noneWallet1,
        newExchangeWallet,
        10,
      );
      assert.equal(20, res[0].toNumber());
      assert.equal('Wallet not in registry service', res[1]);
    });

    it('Should revert due to Wallet Not In Registry Service for Omnibus Wallet FROM', async function () {
      await this.token.issueTokens(omnibusTBEWallet, 1);
      const res = await this.complianceService.preTransferCheck(
        omnibusTBEWallet,
        noneWallet2,
        1,
      );
      assert.equal(20, res[0].toNumber());
      assert.equal('Wallet not in registry service', res[1]);
    });

    it('Should NOT be able to reallocate tokens FROM omnibus wallet to a non-whitelisted wallet', async function () {
      assert.equal(await this.token.balanceOf(noneWallet1), 0);
      await this.token.issueTokens(omnibusTBEWallet, 100);
      assert.equal(await this.token.balanceOf(omnibusTBEWallet), 100);
      expectRevert.unspecified(this.omnibusTBEController
        .bulkTransfer([noneWallet1], ['40']));
      assert.equal(await this.token.balanceOf(noneWallet1), 0);
      assert.equal(await this.token.balanceOf(omnibusTBEWallet), 100);
    });

    it('Pre transfer check with tokens locked', async function () {
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_1,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_1,
      );
      await this.registryService.addWallet(
        wallet,
        investorId.GENERAL_INVESTOR_ID_1,
      );
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_2,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_2,
      );
      await this.registryService.addWallet(
        owner,
        investorId.GENERAL_INVESTOR_ID_2,
      );
      await this.token.setCap(1000);
      await this.token.issueTokens(wallet, 100);
      await this.lockManager.addManualLockRecord(
        wallet,
        95,
        'Test',
        (await latestTime()) + 1000,
      );
      const res = await this.complianceService.preTransferCheck(
        wallet,
        owner,
        10,
      );
      assert.equal(16, res[0].toNumber());
      assert.equal('Tokens locked', res[1]);
    });

    it('Should not change counters when transferring TO Omnibus TBE', async function () {
      await this.complianceConfiguration.setTotalInvestorsLimit(1);
      await this.complianceConfiguration.setUSInvestorsLimit(1);
      await this.complianceConfiguration.setUSAccreditedInvestorsLimit(1);
      await this.complianceConfiguration.setCountryCompliance(
        country.USA,
        compliance.US,
      );
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_1,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_1,
      );
      await this.registryService.addWallet(
        owner,
        investorId.GENERAL_INVESTOR_ID_1,
      );
      await this.registryService.setCountry(
        investorId.GENERAL_INVESTOR_ID_1,
        country.USA,
      );
      await this.registryService.setAttribute(
        investorId.GENERAL_INVESTOR_ID_1,
        2,
        1,
        0,
        'abcde',
      );
      let totalCounter = await this.complianceService.getTotalInvestorsCount();
      let usCount = await this.complianceService.getUSInvestorsCount();
      let usAccredited = await this.complianceService.getUSAccreditedInvestorsCount();
      assert.equal(totalCounter, 0);
      assert.equal(usCount, 0);
      assert.equal(usAccredited, 0);
      await this.token.issueTokens(owner, 100);
      totalCounter = await this.complianceService.getTotalInvestorsCount();
      usCount = await this.complianceService.getUSInvestorsCount();
      usAccredited = await this.complianceService.getUSAccreditedInvestorsCount();
      assert.equal(totalCounter, 1);
      assert.equal(usCount, 1);
      assert.equal(usAccredited, 1);
      assert.equal(await this.token.balanceOfInvestor(investorId.GENERAL_INVESTOR_ID_1), 100);
      await this.token.transfer(omnibusTBEWallet, 100, { from: owner });
      totalCounter = await this.complianceService.getTotalInvestorsCount();
      usCount = await this.complianceService.getUSInvestorsCount();
      usAccredited = await this.complianceService.getUSAccreditedInvestorsCount();
      assert.equal(totalCounter, 1);
      assert.equal(usCount, 1);
      assert.equal(usAccredited, 1);
      assert.equal(await this.token.balanceOf(owner), 0);
      assert.equal(await this.token.balanceOfInvestor(investorId.GENERAL_INVESTOR_ID_1), 0);
    });

    it('Pre transfer check with tokens locked for 1 year (For Us investors)', async function () {
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_1,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_1,
      );
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_2,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_2,
      );
      await this.registryService.setCountry(
        investorId.GENERAL_INVESTOR_ID_1,
        country.USA,
      );
      await this.registryService.setCountry(
        investorId.GENERAL_INVESTOR_ID_2,
        country.USA,
      );
      await this.registryService.addWallet(
        wallet,
        investorId.GENERAL_INVESTOR_ID_1,
      );
      await this.registryService.addWallet(
        owner,
        investorId.GENERAL_INVESTOR_ID_2,
      );
      await this.token.setCap(1000);
      await this.token.issueTokens(wallet, 100);
      await this.complianceConfiguration.setCountryCompliance(
        country.USA,
        compliance.US,
      );
      await this.complianceConfiguration.setCountryCompliance(
        country.FRANCE,
        compliance.EU,
      );
      assert.equal(await this.token.balanceOf(wallet), 100);
      const res = await this.complianceService.preTransferCheck(
        wallet,
        owner,
        10,
      );
      assert.equal(res[0].toNumber(), 32);
      assert.equal(res[1], 'Under lock-up');
    });

    it('Pre transfer check with force accredited', async function () {
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_1,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_1,
      );
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_2,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_2,
      );
      await this.registryService.setCountry(
        investorId.GENERAL_INVESTOR_ID_1,
        country.FRANCE,
      );
      await this.registryService.setCountry(
        investorId.GENERAL_INVESTOR_ID_2,
        country.USA,
      );
      await this.registryService.addWallet(
        wallet,
        investorId.GENERAL_INVESTOR_ID_1,
      );
      await this.registryService.addWallet(
        owner,
        investorId.GENERAL_INVESTOR_ID_2,
      );
      await this.token.setCap(1000);
      await this.token.issueTokens(wallet, 100);
      await this.complianceConfiguration.setCountryCompliance(
        country.USA,
        compliance.US,
      );
      await this.complianceConfiguration.setCountryCompliance(
        country.FRANCE,
        compliance.EU,
      );
      await this.complianceConfiguration.setBlockFlowbackEndTime(1);
      await this.complianceConfiguration.setForceAccredited(true);

      assert.equal(await this.token.balanceOf(wallet), 100);
      const res = await this.complianceService.preTransferCheck(
        wallet,
        owner,
        10,
      );
      assert.equal(res[0].toNumber(), 61);
      assert.equal(res[1], 'Only accredited');
    });

    it('Pre transfer check with US force accredited', async function () {
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_1,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_1,
      );
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_2,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_2,
      );
      await this.registryService.setCountry(
        investorId.GENERAL_INVESTOR_ID_1,
        country.FRANCE,
      );
      await this.registryService.setCountry(
        investorId.GENERAL_INVESTOR_ID_2,
        country.USA,
      );
      await this.registryService.addWallet(
        wallet,
        investorId.GENERAL_INVESTOR_ID_1,
      );
      await this.registryService.addWallet(
        owner,
        investorId.GENERAL_INVESTOR_ID_2,
      );
      await this.token.setCap(1000);
      await this.token.issueTokens(wallet, 100);
      await this.complianceConfiguration.setCountryCompliance(
        country.USA,
        compliance.US,
      );
      await this.complianceConfiguration.setCountryCompliance(
        country.FRANCE,
        compliance.EU,
      );
      await this.complianceConfiguration.setBlockFlowbackEndTime(1);
      await this.complianceConfiguration.setForceAccreditedUS(true);

      assert.equal(await this.token.balanceOf(wallet), 100);
      const res = await this.complianceService.preTransferCheck(
        wallet,
        owner,
        10,
      );
      assert.equal(res[0].toNumber(), 62);
      assert.equal(res[1], 'Only us accredited');
    });

    it('Pre transfer check for full transfer - should return code 50', async function () {
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_1,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_1,
      );
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_2,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_2,
      );
      await this.registryService.setCountry(
        investorId.GENERAL_INVESTOR_ID_1,
        country.USA,
      );
      await this.registryService.setCountry(
        investorId.GENERAL_INVESTOR_ID_2,
        country.USA,
      );
      await this.registryService.addWallet(
        wallet,
        investorId.GENERAL_INVESTOR_ID_1,
      );
      await this.registryService.addWallet(
        owner,
        investorId.GENERAL_INVESTOR_ID_2,
      );
      await this.token.setCap(1000);
      await this.token.issueTokens(wallet, 100);
      await this.complianceConfiguration.setCountryCompliance(
        country.USA,
        compliance.US,
      );
      await this.complianceConfiguration.setCountryCompliance(
        country.FRANCE,
        compliance.EU,
      );
      assert.equal(await this.token.balanceOf(wallet), 100);
      await increaseTime(370 * time.DAYS);
      const res = await this.complianceService.preTransferCheck(
        wallet,
        owner,
        50,
      );
      assert.equal(res[0].toNumber(), 50);
      assert.equal(res[1], 'Only full transfer');
    });

    it('Pre transfer check with world wide force full transfer - should return code 50', async function () {
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_1,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_1,
      );
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_2,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_2,
      );
      await this.registryService.setCountry(
        investorId.GENERAL_INVESTOR_ID_1,
        country.FRANCE,
      );
      await this.registryService.setCountry(
        investorId.GENERAL_INVESTOR_ID_2,
        country.FRANCE,
      );
      await this.registryService.addWallet(
        wallet,
        investorId.GENERAL_INVESTOR_ID_1,
      );
      await this.registryService.addWallet(
        owner,
        investorId.GENERAL_INVESTOR_ID_2,
      );
      await this.token.setCap(1000);
      await this.token.issueTokens(wallet, 100);
      await this.complianceConfiguration.setCountryCompliance(
        country.FRANCE,
        compliance.EU,
      );
      assert.equal(await this.token.balanceOf(wallet), 100);
      await increaseTime(370 * time.DAYS);
      await this.complianceConfiguration.setForceFullTransfer(false);
      await this.complianceConfiguration.setWorldWideForceFullTransfer(true);
      const res = await this.complianceService.preTransferCheck(
        wallet,
        owner,
        50,
      );
      assert.equal(res[0].toNumber(), 50);
      assert.equal(res[1], 'Only full transfer');

      // Finally
      await this.complianceConfiguration.setForceFullTransfer(true);
      await this.complianceConfiguration.setWorldWideForceFullTransfer(false);
    });

    it('Pre transfer check with world wide force full transfer', async function () {
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_1,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_1,
      );
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_2,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_2,
      );
      await this.registryService.setCountry(
        investorId.GENERAL_INVESTOR_ID_1,
        country.GERMANY,
      );
      await this.registryService.setCountry(
        investorId.GENERAL_INVESTOR_ID_2,
        country.FRANCE,
      );
      await this.registryService.addWallet(
        wallet,
        investorId.GENERAL_INVESTOR_ID_1,
      );
      await this.registryService.addWallet(
        owner,
        investorId.GENERAL_INVESTOR_ID_2,
      );
      await this.token.setCap(1000);
      await this.token.issueTokens(wallet, 100);
      await this.complianceConfiguration.setCountryCompliance(
        country.FRANCE,
        compliance.EU,
      );
      assert.equal(await this.token.balanceOf(wallet), 100);
      await increaseTime(370 * time.DAYS);
      const res = await this.complianceService.preTransferCheck(
        wallet,
        owner,
        100,
      );
      assert.equal(res[0].toNumber(), 0);
      assert.equal(res[1], 'Valid');
    });

    it('Pre transfer check from nonUs investor to US - should return code 25', async function () {
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_1,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_1,
      );
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_2,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_2,
      );
      await this.registryService.setCountry(
        investorId.GENERAL_INVESTOR_ID_1,
        country.FRANCE,
      );
      await this.registryService.setCountry(
        investorId.GENERAL_INVESTOR_ID_2,
        country.USA,
      );
      await this.registryService.addWallet(
        wallet,
        investorId.GENERAL_INVESTOR_ID_1,
      );
      await this.registryService.addWallet(
        owner,
        investorId.GENERAL_INVESTOR_ID_2,
      );
      await this.token.setCap(1000);
      await this.token.issueTokens(wallet, 100);
      await this.complianceConfiguration.setCountryCompliance(
        country.USA,
        compliance.US,
      );
      await this.complianceConfiguration.setCountryCompliance(
        country.FRANCE,
        compliance.EU,
      );
      assert.equal(await this.token.balanceOf(wallet), 100);
      const res = await this.complianceService.preTransferCheck(
        wallet,
        owner,
        10,
      );
      assert.equal(res[0].toNumber(), 25);
      assert.equal(res[1], 'Flowback');
    });

    it('Pre transfer check for platform account', async function () {
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_1,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_1,
      );
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_2,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_2,
      );
      await this.registryService.setCountry(
        investorId.GENERAL_INVESTOR_ID_1,
        country.USA,
      );
      await this.registryService.setCountry(
        investorId.GENERAL_INVESTOR_ID_2,
        country.USA,
      );
      await this.registryService.addWallet(
        wallet,
        investorId.GENERAL_INVESTOR_ID_1,
      );
      await this.registryService.addWallet(
        owner,
        investorId.GENERAL_INVESTOR_ID_2,
      );
      await this.walletManager.addPlatformWallet(platformWallet);
      await this.token.setCap(1000);
      await this.token.issueTokens(wallet, 100);
      await this.complianceConfiguration.setCountryCompliance(
        country.USA,
        compliance.US,
      );
      await this.complianceConfiguration.setCountryCompliance(
        country.FRANCE,
        compliance.EU,
      );
      assert.equal(await this.token.balanceOf(wallet), 100);
      const res = await this.complianceService.preTransferCheck(
        wallet,
        platformWallet,
        100,
      );
      assert.equal(res[0].toNumber(), 0);
      assert.equal(res[1], 'Valid');
    });

    it('should not transfer tokens to an investor if japan investor limit is reached', async function () {
      await this.complianceConfiguration.setJPInvestorsLimit(1);
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_1,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_1,
      );
      await this.registryService.addWallet(
        owner,
        investorId.GENERAL_INVESTOR_ID_1,
      );
      await this.registryService.setCountry(
        investorId.GENERAL_INVESTOR_ID_1,
        country.JAPAN,
      );
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_2,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_2,
      );
      await this.registryService.addWallet(
        wallet1,
        investorId.GENERAL_INVESTOR_ID_2,
      );
      await this.registryService.setCountry(
        investorId.GENERAL_INVESTOR_ID_2,
        country.JAPAN,
      );
      await this.token.issueTokens(owner, 100);
      const res = await this.complianceService.preTransferCheck(
        owner,
        wallet1,
        10,
      );
      assert.equal(res[0].toNumber(), 40);
      assert.equal(res[1], 'Max investors in category');
    });

    it('Pre transfer check when transfer ok', async function () {
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_1,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_1,
      );
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_2,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_2,
      );
      await this.registryService.addWallet(
        owner,
        investorId.GENERAL_INVESTOR_ID_1,
      );
      await this.registryService.addWallet(
        wallet,
        investorId.GENERAL_INVESTOR_ID_2,
      );
      await this.registryService.setCountry(
        investorId.GENERAL_INVESTOR_ID_1,
        country.FRANCE,
      );
      await this.registryService.setCountry(
        investorId.GENERAL_INVESTOR_ID_2,
        country.FRANCE,
      );
      await this.complianceConfiguration.setForceAccreditedUS(true); // Should still pass
      await this.token.setCap(1000);
      await this.token.issueTokens(owner, 100);
      const res = await this.complianceService.preTransferCheck(
        owner,
        wallet,
        10,
      );
      assert.equal(0, res[0].toNumber());
      assert.equal('Valid', res[1]);
    });

    it('should allow to full transfer funds even with minimumHoldingsPerInvestor rule set', async function () {
      await this.complianceConfiguration.setMinimumHoldingsPerInvestor(50);
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_1,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_1,
      );
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_2,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_2,
      );
      await this.registryService.addWallet(
        wallet,
        investorId.GENERAL_INVESTOR_ID_1,
      );
      await this.registryService.addWallet(
        wallet1,
        investorId.GENERAL_INVESTOR_ID_2,
      );
      await this.registryService.setCountry(
        investorId.GENERAL_INVESTOR_ID_1,
        'MY',
      );
      await this.registryService.setCountry(
        investorId.GENERAL_INVESTOR_ID_2,
        'MY',
      );
      await this.token.issueTokens(wallet, 100);
      const res = await this.complianceService.preTransferCheck(
        wallet,
        wallet1,
        100,
      );
      assert.equal(0, res[0].toNumber());
      assert.equal('Valid', res[1]);
    });

    it('should NOT allow a partial transfer when below minimumHoldingsPerInvestor rule set', async function () {
      await this.complianceConfiguration.setMinimumHoldingsPerInvestor(50);
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_1,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_1,
      );
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_2,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_2,
      );
      await this.registryService.addWallet(
        wallet,
        investorId.GENERAL_INVESTOR_ID_1,
      );
      await this.registryService.addWallet(
        wallet1,
        investorId.GENERAL_INVESTOR_ID_2,
      );
      await this.registryService.setCountry(
        investorId.GENERAL_INVESTOR_ID_1,
        'MY',
      );
      await this.registryService.setCountry(
        investorId.GENERAL_INVESTOR_ID_2,
        'MY',
      );
      await this.token.issueTokens(wallet, 100);
      const res = await this.complianceService.preTransferCheck(
        wallet,
        wallet1,
        99,
      );
      assert.equal(res[0].toNumber(), 51);
    });
  });

  describe('Pre issuance check', function () {
    it('should not issue tokens below the minimum holdings per investor', async function () {
      await this.complianceConfiguration.setMinimumHoldingsPerInvestor(50);
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_1,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_1,
      );
      await this.registryService.addWallet(
        owner,
        investorId.GENERAL_INVESTOR_ID_1,
      );
      await this.registryService.setCountry(
        investorId.GENERAL_INVESTOR_ID_1,
        country.USA,
      );
      await expectRevert.unspecified(this.token.issueTokens(owner, 10));
    });

    it('should not issue tokens above the maximum holdings per investor', async function () {
      await this.complianceConfiguration.setMaximumHoldingsPerInvestor(300);
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_1,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_1,
      );
      await this.registryService.addWallet(
        owner,
        investorId.GENERAL_INVESTOR_ID_1,
      );
      await this.registryService.setCountry(
        investorId.GENERAL_INVESTOR_ID_1,
        country.USA,
      );
      await expectRevert.unspecified(this.token.issueTokens(owner, 310));
    });

    it('should not issue tokens to a new investor if investor limit is exceeded', async function () {
      await this.complianceConfiguration.setTotalInvestorsLimit(1);
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_1,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_1,
      );
      await this.registryService.addWallet(
        owner,
        investorId.GENERAL_INVESTOR_ID_1,
      );
      await this.registryService.setCountry(
        investorId.GENERAL_INVESTOR_ID_1,
        country.USA,
      );
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_2,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_2,
      );
      await this.registryService.addWallet(
        wallet1,
        investorId.GENERAL_INVESTOR_ID_2,
      );
      await this.registryService.setCountry(
        investorId.GENERAL_INVESTOR_ID_2,
        country.USA,
      );
      await this.token.issueTokens(owner, 100);
      await expectRevert.unspecified(this.token.issueTokens(wallet1, 100));
    });

    it('should transfer from Omnibus even if investor limit is exceeded', async function () {
      await this.complianceConfiguration.setTotalInvestorsLimit(1);
      await this.complianceConfiguration.setUSInvestorsLimit(1);
      await this.complianceConfiguration.setUSAccreditedInvestorsLimit(1);
      await this.complianceConfiguration.setCountryCompliance(
        country.USA,
        compliance.US,
      );
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_1,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_1,
      );
      await this.registryService.addWallet(
        owner,
        investorId.GENERAL_INVESTOR_ID_1,
      );
      await this.registryService.setCountry(
        investorId.GENERAL_INVESTOR_ID_1,
        country.USA,
      );
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_2,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_2,
      );
      await this.registryService.addWallet(
        wallet1,
        investorId.GENERAL_INVESTOR_ID_2,
      );
      await this.registryService.setCountry(
        investorId.GENERAL_INVESTOR_ID_2,
        country.USA,
      );
      await this.registryService.setAttribute(
        investorId.GENERAL_INVESTOR_ID_1,
        2,
        1,
        0,
        'abcde',
      );
      await this.registryService.setAttribute(
        investorId.GENERAL_INVESTOR_ID_2,
        2,
        1,
        0,
        'abcdef',
      );
      await this.token.issueTokens(owner, 100);
      await this.token.issueTokens(omnibusTBEWallet, 100);
      const investorWallets = [wallet1];
      const tokenValues = ['40'];
      await this.omnibusTBEController
        .bulkTransfer(investorWallets, tokenValues);
    });

    it('should not issue tokens to a new investor if japan investor limit is exceeded', async function () {
      await this.complianceConfiguration.setJPInvestorsLimit(1);
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_1,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_1,
      );
      await this.registryService.addWallet(
        owner,
        investorId.GENERAL_INVESTOR_ID_1,
      );
      await this.registryService.setCountry(
        investorId.GENERAL_INVESTOR_ID_1,
        country.JAPAN,
      );
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_2,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_2,
      );
      await this.registryService.addWallet(
        wallet1,
        investorId.GENERAL_INVESTOR_ID_2,
      );
      await this.registryService.setCountry(
        investorId.GENERAL_INVESTOR_ID_2,
        country.JAPAN,
      );
      await this.token.issueTokens(owner, 100);
      await expectRevert.unspecified(this.token.issueTokens(wallet1, 100));
    });

    it('should not issue tokens to a new investor if non accredited limit is exceeded', async function () {
      await this.complianceConfiguration.setNonAccreditedInvestorsLimit(1);
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_1,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_1,
      );
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_2,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_2,
      );
      await this.registryService.addWallet(
        owner,
        investorId.GENERAL_INVESTOR_ID_1,
      );
      await this.registryService.addWallet(
        wallet,
        investorId.GENERAL_INVESTOR_ID_2,
      );
      await this.registryService.setCountry(
        investorId.GENERAL_INVESTOR_ID_1,
        country.FRANCE,
      );
      await this.registryService.setCountry(
        investorId.GENERAL_INVESTOR_ID_2,
        country.FRANCE,
      );
      await this.token.issueTokens(owner, 100);
      await expectRevert.unspecified(this.token.issueTokens(wallet, 100));
    });

    it('should not issue tokens to a new investor if US investors limit is exceeded', async function () {
      await this.complianceConfiguration.setUSInvestorsLimit(1);
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_1,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_1,
      );
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_2,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_2,
      );
      await this.registryService.addWallet(
        owner,
        investorId.GENERAL_INVESTOR_ID_1,
      );
      await this.registryService.addWallet(
        wallet,
        investorId.GENERAL_INVESTOR_ID_2,
      );
      await this.registryService.setCountry(
        investorId.GENERAL_INVESTOR_ID_1,
        country.USA,
      );
      await this.registryService.setCountry(
        investorId.GENERAL_INVESTOR_ID_2,
        country.USA,
      );
      await this.token.issueTokens(owner, 100);
      await expectRevert.unspecified(this.token.issueTokens(wallet, 100));
    });

    it('should not issue tokens to a new investor if US Accredited investors limit is exceeded', async function () {
      await this.complianceConfiguration.setUSAccreditedInvestorsLimit(1);
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_1,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_1,
      );
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_2,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_2,
      );
      await this.registryService.addWallet(
        owner,
        investorId.GENERAL_INVESTOR_ID_1,
      );
      await this.registryService.addWallet(
        wallet,
        investorId.GENERAL_INVESTOR_ID_2,
      );
      await this.registryService.setCountry(
        investorId.GENERAL_INVESTOR_ID_1,
        country.USA,
      );
      await this.registryService.setCountry(
        investorId.GENERAL_INVESTOR_ID_2,
        country.USA,
      );
      await this.registryService.setAttribute(
        investorId.GENERAL_INVESTOR_ID_1,
        2,
        1,
        0,
        'abcde',
      );
      await this.registryService.setAttribute(
        investorId.GENERAL_INVESTOR_ID_2,
        2,
        1,
        0,
        'abcdef',
      );
      await this.token.issueTokens(owner, 100);
      await expectRevert.unspecified(this.token.issueTokens(wallet, 100));
    });

    it('should not issue tokens to a new investor if EU Retail limit is exceeded', async function () {
      await this.complianceConfiguration.setEURetailInvestorsLimit(0);
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_1,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_1,
      );
      await this.registryService.addWallet(
        owner,
        investorId.GENERAL_INVESTOR_ID_1,
      );
      await this.registryService.setCountry(
        investorId.GENERAL_INVESTOR_ID_1,
        country.FRANCE,
      );
      await expectRevert.unspecified(this.token.issueTokens(owner, 100));
    });

    it('should not issue tokens to special issuer wallet', async function () {
      await expectRevert.unspecified(this.token.issueTokens(issuerWallet, 10));
    });

    it('should not issue tokens to special exchange wallet', async function () {
      await this.trustService.setRole(ownerExchangeWallet, roles.EXCHANGE);
      await this.walletManager.addExchangeWallet(newExchangeWallet, ownerExchangeWallet);
      await expectRevert.unspecified(this.token.issueTokens(newExchangeWallet, 10));
    });

    it('should allow issue tokens to special platform wallet', async function () {
      await this.walletManager.addPlatformWallet(platformWallet);
      await this.token.issueTokens(platformWallet, 10);
      assert.equal(await this.token.balanceOf(platformWallet), 10);
    });
  });

  describe('Check whitelisted', function () {
    it('should be false when address is issuer', async function () {
      const isWhitelisted = await this.complianceService.checkWhitelisted(issuerWallet);
      assert.equal(isWhitelisted, false);
    });
    it('should be true when address is exchange', async function () {
      await this.trustService.setRole(ownerExchangeWallet, roles.EXCHANGE);
      await this.walletManager.addExchangeWallet(newExchangeWallet, ownerExchangeWallet);
      const isWhitelisted = await this.complianceService.checkWhitelisted(newExchangeWallet);
      assert.equal(isWhitelisted, false);
    });
    it('should be true when address is investor', async function () {
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_1,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_1,
      );
      await this.registryService.addWallet(
        wallet,
        investorId.GENERAL_INVESTOR_ID_1,
      );
      const isWhitelisted = await this.complianceService.checkWhitelisted(wallet);
      assert.equal(isWhitelisted, true);
    });
    it('should be true when address is platform', async function () {
      await this.walletManager.addPlatformWallet(platformWallet);
      const isWhitelisted = await this.complianceService.checkWhitelisted(platformWallet);
      assert.equal(isWhitelisted, true);
    });
  });

  describe('Check on chain cap / authorized securities', function () {
    it('should not allow to issue tokens above the max authorized securities (on chain cap)', async function () {
      await this.complianceConfiguration.setAuthorizedSecurities(10);
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_1,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_1,
      );
      await this.registryService.addWallet(
        wallet,
        investorId.GENERAL_INVESTOR_ID_1,
      );
      await this.registryService.setCountry(
        investorId.GENERAL_INVESTOR_ID_1,
        country.FRANCE,
      );
      expectRevert.unspecified(this.token.issueTokens(wallet, 11));
    });
    it('should not allow to issue tokens above the max authorized securities using totalSupply', async function () {
      await this.complianceConfiguration.setAuthorizedSecurities(100);
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_1,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_1,
      );
      await this.registryService.addWallet(
        wallet,
        investorId.GENERAL_INVESTOR_ID_1,
      );
      await this.registryService.setCountry(
        investorId.GENERAL_INVESTOR_ID_1,
        country.USA,
      );
      await this.token.issueTokens(wallet, 40);
      await this.token.issueTokens(wallet, 40);
      expectRevert.unspecified(this.token.issueTokens(wallet, 21));
    });
    it('should allow to issue tokens up to the max authorized securities', async function () {
      await this.complianceConfiguration.setAuthorizedSecurities(100);
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_1,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_1,
      );
      await this.registryService.addWallet(
        wallet,
        investorId.GENERAL_INVESTOR_ID_1,
      );
      await this.registryService.setCountry(
        investorId.GENERAL_INVESTOR_ID_1,
        country.FRANCE,
      );
      await this.token.issueTokens(wallet, 40);
      await this.token.issueTokens(wallet, 40);
      await this.token.issueTokens(wallet, 20);
    });
    it('should allow to issue any amount of tokens if the authorized securities is 0', async function () {
      await this.complianceConfiguration.setAuthorizedSecurities(0);
      await this.registryService.registerInvestor(
        investorId.GENERAL_INVESTOR_ID_1,
        investorId.GENERAL_INVESTOR_COLLISION_HASH_1,
      );
      await this.registryService.addWallet(
        wallet,
        investorId.GENERAL_INVESTOR_ID_1,
      );
      await this.registryService.setCountry(
        investorId.GENERAL_INVESTOR_ID_1,
        country.FRANCE,
      );
      await this.token.issueTokens(wallet, 1000);
      await this.token.issueTokens(wallet, 2000);
    });
  });
});

contract('ComplianceServiceRegulated: issuance records cleanup', function ([
  owner,
  investorWallet,
  investorWallet2,
]) {
  const ISSUANCES_COUNTERS_SLOT = 11;
  const DAY = 24 * 60 * 60;
  const investor = 'cleanup-investor-1';
  const investor2 = 'cleanup-investor-2';

  async function issuanceRecords (complianceService, id) {
    const slot = web3.utils.soliditySha3({ t: 'string', v: id }, { t: 'uint256', v: ISSUANCES_COUNTERS_SLOT });
    return web3.utils.toBN(await web3.eth.getStorageAt(complianceService.address, slot)).toNumber();
  }

  async function transferable (testObject, wallet) {
    return (await testObject.complianceService.getComplianceTransferableTokens(wallet, await latestTime(), DAY)).toNumber();
  }

  before(async function () {
    await deployContracts(
      this,
      artifacts,
      complianceType.NORMAL,
      lockManagerType.INVESTOR,
    );
    await this.complianceConfiguration.setNonUSLockPeriod(DAY);
    await this.registryService.registerInvestor(investor, '');
    await this.registryService.addWallet(investorWallet, investor);
    await this.registryService.registerInvestor(investor2, '');
    await this.registryService.addWallet(investorWallet2, investor2);
  });

  it('Should remove expired issuance records, at most 20 per pass', async function () {
    for (let i = 0; i < 45; i++) {
      await this.token.issueTokens(investorWallet, 100);
    }
    // nothing has expired yet, so nothing is removed
    assert.equal(await issuanceRecords(this.complianceService, investor), 45);
    assert.equal(await transferable(this, investorWallet), 0);

    await increaseTime(2 * DAY);
    assert.equal(await transferable(this, investorWallet), 4500);

    // an issuance removes 20 of the 45 expired records and adds the new one
    await this.token.issueTokens(investorWallet, 100);
    assert.equal(await issuanceRecords(this.complianceService, investor), 26);
    assert.equal(await transferable(this, investorWallet), 4500);

    // a transfer removes 20 more; the record that is still locked is skipped and kept
    await this.token.transfer(investorWallet2, 1000, { from: investorWallet });
    assert.equal(await issuanceRecords(this.complianceService, investor), 6);
    assert.equal(await issuanceRecords(this.complianceService, investor2), 0);
    assert.equal(await transferable(this, investorWallet), 3500);

    // the remaining expired records go on the next pass; the locked one stays until it expires
    await this.token.transfer(investorWallet2, 1000, { from: investorWallet });
    assert.equal(await issuanceRecords(this.complianceService, investor), 1);
    assert.equal(await transferable(this, investorWallet), 2500);
    await expectRevert.unspecified(this.token.transfer(investorWallet2, 2501, { from: investorWallet }));

    await increaseTime(2 * DAY);
    await this.token.transfer(investorWallet2, 2600, { from: investorWallet });
    assert.equal(await issuanceRecords(this.complianceService, investor), 0);
    assert.equal((await this.token.balanceOf(investorWallet)).toNumber(), 0);
  });

  it('Should keep issuance records that are still locked', async function () {
    await this.token.issueTokens(investorWallet, 100);
    await increaseTime(2 * DAY);
    await this.token.issueTokens(investorWallet, 100);
    await this.token.issueTokens(investorWallet, 100);

    // the first record expired and was removed by the later issuances; the two recent ones remain and still lock 200
    assert.equal(await issuanceRecords(this.complianceService, investor), 2);
    await expectRevert.unspecified(this.token.transfer(investorWallet2, 101, { from: investorWallet }));
    await this.token.transfer(investorWallet2, 100, { from: investorWallet });
    assert.equal(await issuanceRecords(this.complianceService, investor), 2);
  });

  it('Should reach expired records that sit behind more than 20 locked ones', async function () {
    // the two records left by the previous test expire and are removed by the first issuance below
    await increaseTime(2 * DAY);
    const balanceBefore = (await this.token.balanceOf(investorWallet)).toNumber();

    // 30 records that will expire first, then 30 more issued 14 hours later
    for (let i = 0; i < 30; i++) {
      await this.token.issueTokens(investorWallet, 100);
    }
    await increaseTime(14 * 60 * 60);
    for (let i = 0; i < 30; i++) {
      await this.token.issueTokens(investorWallet, 100);
    }
    assert.equal(await issuanceRecords(this.complianceService, investor), 60);

    // 12 hours later the first 30 have expired and the last 30 are still locked
    await increaseTime(12 * 60 * 60);
    assert.equal(await transferable(this, investorWallet), balanceBefore + 3000);

    // each removal moves a locked record to the front; they are skipped, so every pass still removes 20 expired ones
    await this.token.transfer(investorWallet2, 1, { from: investorWallet });
    assert.equal(await issuanceRecords(this.complianceService, investor), 40);
    await this.token.transfer(investorWallet2, 1, { from: investorWallet });
    assert.equal(await issuanceRecords(this.complianceService, investor), 30);

    // only the 30 locked records are left, and they still lock their 3000 tokens
    await this.token.transfer(investorWallet2, 1, { from: investorWallet });
    assert.equal(await issuanceRecords(this.complianceService, investor), 30);
    assert.equal(await transferable(this, investorWallet), balanceBefore + 2997);
    await expectRevert.unspecified(this.token.transfer(investorWallet2, balanceBefore + 2998, { from: investorWallet }));
  });
});

contract('ComplianceServiceRegulated: investor counters', function ([
  owner,
  walletA,
  walletA2,
  walletB,
]) {
  const investorA = 'counters-investor-a';
  const investorB = 'counters-investor-b';
  const ACCREDITED = 2;
  const APPROVED = 1;

  async function counters (testObject) {
    return [
      (await testObject.complianceService.getTotalInvestorsCount()).toNumber(),
      (await testObject.complianceService.getUSInvestorsCount()).toNumber(),
      (await testObject.complianceService.getAccreditedInvestorsCount()).toNumber(),
      (await testObject.complianceService.getUSAccreditedInvestorsCount()).toNumber(),
    ].join(',');
  }

  before(async function () {
    await deployContracts(
      this,
      artifacts,
      complianceType.NORMAL,
      lockManagerType.INVESTOR,
    );
    await this.complianceConfiguration.setCountryCompliance(country.USA, compliance.US);
    for (const [id, wallets] of [[investorA, [walletA, walletA2]], [investorB, [walletB]]]) {
      await this.registryService.registerInvestor(id, '');
      await this.registryService.setCountry(id, country.USA);
      await this.registryService.setAttribute(id, ACCREDITED, APPROVED, 0, '');
      for (const w of wallets) {
        await this.registryService.addWallet(w, id);
      }
    }
    await this.token.issueTokens(walletA, 2);
    await increaseTime(2 * time.YEARS);
  });

  it('Should not change the counters on transfers between wallets of the same investor', async function () {
    assert.equal(await counters(this), '1,1,1,1');
    await this.token.transfer(walletA2, 2, { from: walletA });
    assert.equal(await counters(this), '1,1,1,1');
    await this.token.transfer(walletA, 2, { from: walletA2 });
    assert.equal(await counters(this), '1,1,1,1');
  });

  it('Should not inflate the counters when two investors pass their whole balance back and forth', async function () {
    for (let i = 0; i < 5; i++) {
      await this.token.transfer(walletB, 2, { from: walletA });
      await this.token.transfer(walletA, 2, { from: walletB });
    }
    assert.equal(await counters(this), '1,1,1,1');
  });

  it('Should count both investors after a partial transfer and one again after the rest follows', async function () {
    await this.token.transfer(walletB, 1, { from: walletA });
    assert.equal(await counters(this), '2,2,2,2');
    await this.token.transfer(walletB, 1, { from: walletA });
    assert.equal(await counters(this), '1,1,1,1');
  });
});

contract('ComplianceServiceRegulated: platform wallets and the investor caps', function ([
  owner,
  investorWallet,
  platformWalletAddress,
  investorWallet2,
]) {
  before(async function () {
    await deployContracts(
      this,
      artifacts,
      complianceType.NORMAL,
      lockManagerType.INVESTOR,
    );
    await this.registryService.registerInvestor('caps-investor-1', '');
    await this.registryService.addWallet(investorWallet, 'caps-investor-1');
    await this.registryService.registerInvestor('caps-investor-2', '');
    await this.registryService.addWallet(investorWallet2, 'caps-investor-2');
    await this.walletManager.addPlatformWallet(platformWalletAddress);
    await this.token.issueTokens(investorWallet, 100);
    await this.complianceConfiguration.setTotalInvestorsLimit(1);
  });

  it('Should allow issuing to a platform wallet when the total investors limit is reached', async function () {
    assert.equal((await this.complianceService.getTotalInvestorsCount()).toNumber(), 1);
    await this.token.issueTokens(platformWalletAddress, 100);
    assert.equal((await this.token.balanceOf(platformWalletAddress)).toNumber(), 100);
    assert.equal((await this.complianceService.getTotalInvestorsCount()).toNumber(), 1);
  });

  it('Should apply the total investors limit to a platform wallet sending its whole balance to a new investor', async function () {
    await expectRevert(
      this.token.transfer(investorWallet2, 100, { from: platformWalletAddress }),
      'Max investors in category',
    );
    // an existing holder is not a new investor, so the platform wallet can still send to it
    await this.token.transfer(investorWallet, 100, { from: platformWalletAddress });
    assert.equal((await this.token.balanceOf(investorWallet)).toNumber(), 200);
  });
});

contract('ComplianceServiceRegulated: issuance accreditation and regional minimum holdings', function ([
  owner,
  usWallet,
  euWallet,
  otherWallet,
  platformWalletAddress,
]) {
  const ACCREDITED = 2;
  const APPROVED = 1;

  before(async function () {
    await deployContracts(
      this,
      artifacts,
      complianceType.NORMAL,
      lockManagerType.INVESTOR,
    );
    await this.complianceConfiguration.setCountryCompliance(country.USA, compliance.US);
    await this.complianceConfiguration.setCountryCompliance(country.FRANCE, compliance.EU);
    await this.complianceConfiguration.setEURetailInvestorsLimit(10);
    for (const [id, wallet, investorCountry] of [['acc-us', usWallet, country.USA], ['acc-eu', euWallet, country.FRANCE], ['acc-other', otherWallet, country.ISRAEL]]) {
      await this.registryService.registerInvestor(id, '');
      await this.registryService.setCountry(id, investorCountry);
      await this.registryService.addWallet(wallet, id);
    }
    await this.walletManager.addPlatformWallet(platformWalletAddress);
  });

  it('Should reject issuance to a non accredited US investor when forceAccreditedUS is set', async function () {
    await this.complianceConfiguration.setForceAccreditedUS(true);
    await expectRevert(this.token.issueTokens(usWallet, 100), 'Only us accredited');
    // the US rule does not apply to an investor of another region
    await this.token.issueTokens(otherWallet, 100);
    await this.complianceConfiguration.setForceAccreditedUS(false);
  });

  it('Should reject issuance to a non accredited investor when forceAccredited is set', async function () {
    await this.complianceConfiguration.setForceAccredited(true);
    await expectRevert(this.token.issueTokens(euWallet, 100), 'Only accredited');

    await this.registryService.setAttribute('acc-eu', ACCREDITED, APPROVED, 0, '');
    await this.token.issueTokens(euWallet, 100);
    assert.equal((await this.token.balanceOf(euWallet)).toNumber(), 100);

    // a platform wallet is not an investor and is not subject to the accreditation rule
    await this.token.issueTokens(platformWalletAddress, 100);
    assert.equal((await this.token.balanceOf(platformWalletAddress)).toNumber(), 100);
    await this.complianceConfiguration.setForceAccredited(false);
  });

  it('Should enforce the US and EU minimum holdings on issuance', async function () {
    await this.complianceConfiguration.setMinUSTokens(100);
    await this.complianceConfiguration.setMinEUTokens(200);

    await expectRevert(this.token.issueTokens(usWallet, 99), 'Amount of tokens under min');
    await this.token.issueTokens(usWallet, 100);
    await expectRevert(this.token.issueTokens(euWallet, 99), 'Amount of tokens under min');
    await this.token.issueTokens(euWallet, 100);
    // once the investor is above the minimum, a small issuance is accepted
    await this.token.issueTokens(usWallet, 1);
    assert.equal((await this.token.balanceOf(usWallet)).toNumber(), 101);
  });
});

contract('ComplianceServiceRegulated: EU retail investors limit on transfers', function ([
  owner,
  retailWallet,
  qualifiedWallet,
  newRetailWallet,
]) {
  const QUALIFIED = 4;
  const APPROVED = 1;

  before(async function () {
    await deployContracts(
      this,
      artifacts,
      complianceType.NORMAL,
      lockManagerType.INVESTOR,
    );
    await this.complianceConfiguration.setCountryCompliance(country.FRANCE, compliance.EU);
    await this.complianceConfiguration.setEURetailInvestorsLimit(1);
    for (const [id, wallet] of [['eu-retail', retailWallet], ['eu-qualified', qualifiedWallet], ['eu-retail-new', newRetailWallet]]) {
      await this.registryService.registerInvestor(id, '');
      await this.registryService.setCountry(id, country.FRANCE);
      await this.registryService.addWallet(wallet, id);
    }
    await this.registryService.setAttribute('eu-qualified', QUALIFIED, APPROVED, 0, '');
    await this.token.issueTokens(qualifiedWallet, 100);
    await this.token.issueTokens(retailWallet, 100);
    await increaseTime(2 * time.YEARS);
  });

  it('Should apply the limit when a qualified investor sends its whole balance to a new retail investor of the same country', async function () {
    assert.equal((await this.complianceService.getEURetailInvestorsCount(country.FRANCE)).toNumber(), 1);

    // a qualified sender does not free a retail slot, so the limit applies even on a whole-balance transfer
    await expectRevert(
      this.token.transfer(newRetailWallet, 100, { from: qualifiedWallet }),
      'Max investors in category',
    );

    // a retail sender leaving with its whole balance frees its slot for the new retail investor
    await this.token.transfer(newRetailWallet, 100, { from: retailWallet });
    assert.equal((await this.complianceService.getEURetailInvestorsCount(country.FRANCE)).toNumber(), 1);
  });
});

contract('ComplianceServiceRegulated: investor locks and platform wallets', function ([
  owner,
  investorWallet,
  investorWallet2,
  platformWalletAddress,
]) {
  const investor = 'locks-investor';

  before(async function () {
    await deployContracts(
      this,
      artifacts,
      complianceType.NORMAL,
      lockManagerType.INVESTOR,
    );
    await this.registryService.registerInvestor(investor, '');
    await this.registryService.addWallet(investorWallet, investor);
    await this.registryService.addWallet(investorWallet2, investor);
    await this.walletManager.addPlatformWallet(platformWalletAddress);
    await this.token.issueTokens(investorWallet, 100);
  });

  it('Should not let a fully locked investor transfer to a platform wallet or between its own wallets', async function () {
    await this.lockManager.lockInvestor(investor);
    await expectRevert(this.token.transfer(platformWalletAddress, 10, { from: investorWallet }), 'Tokens locked');
    await expectRevert(this.token.transfer(investorWallet2, 10, { from: investorWallet }), 'Tokens locked');

    await this.lockManager.unlockInvestor(investor);
    await this.token.transfer(platformWalletAddress, 10, { from: investorWallet });
    await this.token.transfer(investorWallet2, 10, { from: investorWallet });
    assert.equal((await this.token.balanceOf(platformWalletAddress)).toNumber(), 10);
    assert.equal((await this.token.balanceOf(investorWallet2)).toNumber(), 10);
  });

  it('Should apply a partial lock to transfers to a platform wallet but not between wallets of the same investor', async function () {
    // the investor holds 90 (80 + 10): lock 70, leaving 20 transferable
    await this.lockManager.addManualLockRecord(investorWallet, 70, 'test', (await latestTime()) + time.YEARS);

    await expectRevert(this.token.transfer(platformWalletAddress, 21, { from: investorWallet }), 'Tokens locked');
    await this.token.transfer(platformWalletAddress, 20, { from: investorWallet });
    // moving tokens between wallets of the same investor is not limited by the partial lock
    await this.token.transfer(investorWallet2, 60, { from: investorWallet });
    assert.equal((await this.token.balanceOf(investorWallet2)).toNumber(), 70);
  });

  it('Should not apply investor locks to a platform wallet sender', async function () {
    await this.token.transfer(investorWallet, 30, { from: platformWalletAddress });
    assert.equal((await this.token.balanceOf(platformWalletAddress)).toNumber(), 0);
  });
});
