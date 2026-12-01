const crypto = require('crypto');
const deployContracts = require('../utils').deployContracts;
const { expectRevert } = require('@openzeppelin/test-helpers');
const globals = require('../../utils/globals');
const roles = globals.roles;
const complianceType = globals.complianceType;
const lockManagerType = globals.lockManagerType;
const attributeType = globals.attributeType;
const attributeStatus = globals.attributeStatus;
const investorId = require('../fixtures').InvestorId;

const investorFullName = 'olegvoytenko';
const investorBirthDate = '28091994';
const investorIdNumber = 'MT753328';
const investorCountry = 'Ukraine';

const generatedInvestorId = generateInvestorId(
  investorFullName,
  investorBirthDate,
  investorIdNumber,
);
const investorCollisionHash = generateCollisionHash(
  investorFullName,
  investorBirthDate,
);

const attributeTypes = [
  attributeType.KYC_APPROVED,
  attributeType.ACCREDITED,
  attributeType.QUALIFIED,
  attributeType.PROFESSIONAL,
];
const attributeStatuses = [
  attributeStatus.PENDING,
  attributeStatus.APPROVED,
  attributeStatus.REJECTED,
];

const expiry = '10072018';
const proofHash = generateRandomInvestorId();

contract('RegistryService', async function ([
  owner,
  issuerWallet1,
  issuerWallet2,
  exchangeAccount,
  wallet1,
  wallet2,
  wallet3,
  exchangeWallet,
  additionalWallet,
  omnibusWallet,
]) {
  before(async function () {
    await deployContracts(
      this,
      artifacts,
      complianceType.NORMAL,
      lockManagerType.WALLET,
      [omnibusWallet],
    );
  });

  describe('Registry service', function () {
    describe('Register the new investor flow', function () {
      describe('Register investor', function () {
        it(`Checking the role for the creator account - ${owner} - should be MASTER - ${roles.MASTER}`, async function () {
          const role = await this.trustService.getRole(owner);

          assert.equal(role.words[0], roles.MASTER);
        });

        it('Trying to register the new investor', async function () {
          const { logs } = await this.registryService.registerInvestor(
            generatedInvestorId,
            investorCollisionHash,
          );

          assert.equal(logs.length, 1);
          assert.equal(logs[0].event, 'DSRegistryServiceInvestorAdded');
          assert.equal(logs[0].args.investorId, generatedInvestorId);
          assert.equal(logs[0].args.sender, owner);
        });

        describe('Register investor: negative tests ', function () {
          it('Trying to register an investor with empty id - should be an error', async function () {
            await expectRevert.unspecified(
              this.registryService.registerInvestor(
                '',
                investorCollisionHash,
              ),
            );
          });
          it('Trying to register the same account twice - should be an error', async function () {
            await expectRevert.unspecified(
              this.registryService.registerInvestor(
                generatedInvestorId,
                investorCollisionHash,
              ),
            );
          });

          it(`Trying to register the new investor using the account - ${wallet1} with NONE - ${roles.NONE} permissions - should be the error`, async function () {
            const newInvestorId = generateRandomInvestorId();
            const role = await this.trustService.getRole(wallet1);

            assert.equal(role.words[0], roles.NONE);
            await expectRevert.unspecified(
              this.registryService.registerInvestor(
                newInvestorId,
                investorCollisionHash,
                { from: wallet1 },
              ),
            );
          });
        });
      });

      describe('SET | GET the country', function () {
        it('Trying to set the country for the investor', async function () {
          const { logs } = await this.registryService.setCountry(
            generatedInvestorId,
            investorCountry,
          );

          assert.equal(logs.length, 1);
          assert.equal(
            logs[0].event,
            'DSRegistryServiceInvestorCountryChanged',
          );
          assert.equal(logs[0].args.investorId, generatedInvestorId);
          assert.equal(logs[0].args.sender, owner);
        });

        it('Trying to get the country for investor', async function () {
          const country = await this.registryService.getCountry(
            generatedInvestorId,
          );

          assert.equal(country, investorCountry);
        });

        describe('SET | GET the country: negative tests', function () {
          it(`Trying to set the country using the account with NONE - ${roles.NONE} permissions - should be the error`, async function () {
            const newInvestorId = generateRandomInvestorId();
            const role = await this.trustService.getRole(wallet1);

            assert.equal(role.words[0], roles.NONE);
            await expectRevert.unspecified(
              this.registryService.setCountry(newInvestorId, investorCountry, {
                from: wallet1,
              }),
            );
          });

          it('Trying to set the country for the investor with wrong ID - should be the error', async function () {
            const newInvestorId = generateRandomInvestorId();

            await expectRevert.unspecified(
              this.registryService.setCountry(newInvestorId, investorCountry),
            );
          });

          it('Trying to get the country for the investor with wrong ID - should be empty', async function () {
            const newInvestorId = generateRandomInvestorId();

            const country = await this.registryService.getCountry(
              newInvestorId,
            );
            assert.equal(country, '');
          });
        });
      });

      describe('Collision hash', function () {
        it('Trying to get the collision hash', async function () {
          const collisionHash = await this.registryService.getCollisionHash(
            generatedInvestorId,
          );

          assert.equal(collisionHash, investorCollisionHash);
        });

        describe('Collision hash: negative tests', function () {
          it('Trying to get the collision hash for the investor with wrong ID - should be empty', async function () {
            const newInvestorId = generateRandomInvestorId();

            const collisionHash = await this.registryService.getCollisionHash(
              newInvestorId,
            );

            assert.equal(collisionHash, '');
          });
        });
      });

      describe('Attributes', function () {
        it('Trying to set and get the attributes', async function () {
          for (let i = 0; i < attributeTypes.length; i++) {
            for (let j = 0; j < attributeStatuses.length; j++) {
              const { logs } = await this.registryService.setAttribute(
                generatedInvestorId,
                attributeTypes[i],
                attributeStatuses[j],
                expiry,
                proofHash,
              );

              assert.equal(logs.length, 1);
              assert.equal(
                logs[0].event,
                'DSRegistryServiceInvestorAttributeChanged',
              );
              assert.equal(logs[0].args.investorId, generatedInvestorId);
              assert.equal(logs[0].args.sender, owner);

              const attributeValue = await this.registryService.getAttributeValue(
                generatedInvestorId,
                attributeTypes[i],
              );

              assert.equal(attributeValue.words[0], attributeStatuses[j]);
            }
          }
        });

        it('Trying to get the attribute expire', async function () {
          const attributeExpiry = await this.registryService.getAttributeExpiry(
            generatedInvestorId,
            attributeType.KYC_APPROVED,
          );

          assert.equal(attributeExpiry, expiry);
        });

        it('Trying to get the attribute proof hash', async function () {
          const attributeProofHash = await this.registryService.getAttributeProofHash(
            generatedInvestorId,
            attributeType.KYC_APPROVED,
          );

          assert.equal(attributeProofHash, proofHash);
        });

        describe('Attributes: negative tests', function () {
          it(`Trying to set the attribute using the account with NONE - ${roles.NONE} permissions - should be the error`, async function () {
            const role = await this.trustService.getRole(wallet1);

            assert.equal(role.words[0], roles.NONE);
            await expectRevert.unspecified(
              this.registryService.setAttribute(
                generatedInvestorId,
                attributeType.KYC_APPROVED,
                attributeStatus.PENDING,
                expiry,
                proofHash,
                { from: wallet1 },
              ),
            );
          });

          it('Trying to set the attribute for the investor with wrong ID - should be the error', async function () {
            const newInvestorId = generateRandomInvestorId();

            await expectRevert.unspecified(
              this.registryService.setAttribute(
                newInvestorId,
                attributeType.KYC_APPROVED,
                attributeStatus.PENDING,
                expiry,
                proofHash,
              ),
            );
          });

          it('Trying to get the attribute for the investor with wrong ID - should be empty', async function () {
            const newInvestorId = generateRandomInvestorId();

            const value = await this.registryService.getAttributeValue(
              newInvestorId,
              attributeType.KYC_APPROVED,
            );

            assert.equal(value, roles.NONE);
          });
        });
      });

      describe('Wallets', function () {
        before(async function () {
          await this.trustService.setRole(issuerWallet1, roles.ISSUER);
          await this.registryService.addWallet(
            issuerWallet2,
            generatedInvestorId,
            {
              from: issuerWallet1,
            },
          );
          await this.trustService.setRole(exchangeAccount, roles.EXCHANGE);
          await this.registryService.addWallet(
            exchangeWallet,
            generatedInvestorId,
            {
              from: exchangeAccount,
            },
          );
        });
        it(`Trying to add the wallet - ${wallet2}`, async function () {
          const { logs } = await this.registryService.addWallet(
            wallet2,
            generatedInvestorId,
          );

          assert.equal(logs.length, 1);
          assert.equal(logs[0].event, 'DSRegistryServiceWalletAdded');
          assert.equal(logs[0].args.investorId, generatedInvestorId);
          assert.equal(logs[0].args.wallet, wallet2);
          assert.equal(logs[0].args.sender, owner);
        });

        it(`Trying to remove the wallet with MASTER - ${roles.MASTER} permissions`, async function () {
          const { logs } = await this.registryService.removeWallet(
            wallet2,
            generatedInvestorId,
          );

          assert.equal(logs.length, 1);
          assert.equal(logs[0].event, 'DSRegistryServiceWalletRemoved');
        });

        it(`Trying to remove the wallet with ISSUER - ${roles.ISSUER} permissions`, async function () {
          const role = await this.trustService.getRole(issuerWallet1);

          assert.equal(role.words[0], roles.ISSUER);

          const { logs } = await this.registryService.removeWallet(
            issuerWallet2,
            generatedInvestorId,
            { from: issuerWallet1 },
          );

          assert.equal(logs.length, 1);
          assert.equal(logs[0].event, 'DSRegistryServiceWalletRemoved');
        });

        it(`Trying to remove the wallet with EXCHANGE - ${roles.EXCHANGE} permissions (same one that created the wallet)`, async function () {
          const role = await this.trustService.getRole(exchangeAccount);

          assert.equal(role.words[0], roles.EXCHANGE);

          const { logs } = await this.registryService.removeWallet(
            exchangeWallet,
            generatedInvestorId,
            { from: exchangeAccount },
          );

          assert.equal(logs.length, 1);
          assert.equal(logs[0].event, 'DSRegistryServiceWalletRemoved');
        });

        describe('Wallets: negative tests', function () {
          before(async function () {
            await this.registryService.addWallet(wallet2, generatedInvestorId);
            this.registryService.addWallet(
              exchangeWallet,
              generatedInvestorId,
              {
                from: exchangeAccount,
              },
            );
          });

          it('Trying to add the wallet with NONE permissions', async function () {
            const role = await this.trustService.getRole(wallet1);

            assert.equal(role.words[0], roles.NONE);
            await expectRevert.unspecified(
              this.registryService.addWallet(wallet3, generatedInvestorId, {
                from: wallet1,
              }),
            );
          });

          it('Trying to add the same wallet - should be the error', async function () {
            await expectRevert.unspecified(
              this.registryService.addWallet(wallet2, generatedInvestorId),
            );
          });

          it('Trying to remove the wallet from the investor that doesn\'t exist - should be the error', async function () {
            const newInvestorId = generateRandomInvestorId();

            await expectRevert.unspecified(
              this.registryService.removeWallet(wallet2, newInvestorId),
            );
          });

          it('Trying to remove the wallet with the wrong investor - should be the error', async function () {
            await expectRevert.unspecified(
              this.registryService.removeWallet(wallet2, issuerWallet2),
            );
          });

          it('Trying to remove the wallet that doesn\'t exist - should be the error', async function () {
            await expectRevert.unspecified(
              this.registryService.removeWallet(
                additionalWallet,
                generatedInvestorId,
              ),
            );
          });

          it('Trying to remove the wallet by an exchange which didn\'t create it - should be the error', async function () {
            this.trustService.setRole(additionalWallet, roles.EXCHANGE);
            await expectRevert.unspecified(
              this.registryService.removeWallet(
                exchangeWallet,
                generatedInvestorId,
                {
                  from: additionalWallet,
                },
              ),
            );
          });

          it('Trying to remove the wallet by a wallet without permissions - should be the error', async function () {
            await expectRevert.unspecified(
              this.registryService.removeWallet(
                exchangeWallet,
                generatedInvestorId,
                {
                  from: wallet2,
                },
              ),
            );
          });

          it('A wallet trying to remove itself - should be the error', async function () {
            await expectRevert.unspecified(
              this.registryService.removeWallet(
                exchangeWallet,
                generatedInvestorId,
                {
                  from: exchangeWallet,
                },
              ),
            );
          });
        });
      });

      describe('Get the investor', function () {
        it('Trying to get the investor', async function () {
          const investorID = await this.registryService.getInvestor(wallet2);

          assert.equal(investorID, generatedInvestorId);
        });

        it('Trying to get the investor details', async function () {
          const investorDetails = await this.registryService.getInvestorDetails(
            wallet2,
          );

          assert.equal(investorDetails[0], generatedInvestorId);
          assert.equal(investorDetails[1], investorCountry);
        });
        describe('Get the investor: negative tests', function () {
          it('Trying to get the investor using the wrong Wallet - should be empty', async function () {
            const investor = await this.registryService.getInvestor(
              additionalWallet,
            );

            assert.equal(investor, '');
          });

          it('Trying to get the investor details using the wrong Wallet - should be empty', async function () {
            const investorDetails = await this.registryService.getInvestorDetails(
              additionalWallet,
            );

            assert.deepEqual(investorDetails, { 0: '', 1: '' });
          });
        });
      });
    });

    describe('Omnibus controller', function () {
      before(async function () {
        await this.registryService.registerInvestor(
          investorId.OMNIBUS_WALLET_INVESTOR_ID_1,
          investorId.OMNIBUS_WALLET_INVESTOR_ID_1,
        );
      });

      it('Should not allow adding an omnibus wallet', async function () {
        await expectRevert(
          this.registryService.addOmnibusWallet(
            investorId.OMNIBUS_WALLET_INVESTOR_ID_1,
            omnibusWallet,
            this.omnibusController1.address,
          ),
          'Omnibus wallets are not supported',
        );

        assert.equal(
          await this.registryService.isOmnibusWallet(omnibusWallet),
          false,
        );
        assert.equal(await this.registryService.isWallet(omnibusWallet), false);
        assert.equal(
          await this.registryService.getOmnibusWalletController(omnibusWallet),
          '0x0000000000000000000000000000000000000000',
        );
      });

      it('Should revert when removing an omnibus wallet that does not exist', async function () {
        await expectRevert(
          this.registryService.removeOmnibusWallet(
            investorId.OMNIBUS_WALLET_INVESTOR_ID_1,
            omnibusWallet,
          ),
          'Unknown omnibus wallet',
        );
      });
    });
  });
});

contract('RegistryService: audit fixes', async function ([
  owner,
  wallet1,
  wallet2,
  oldPlatformWallet,
]) {
  const investor = generateRandomInvestorId();
  const otherInvestor = generateRandomInvestorId();
  const US = 1;

  before(async function () {
    await deployContracts(
      this,
      artifacts,
      complianceType.NORMAL,
      lockManagerType.INVESTOR,
    );
    await this.complianceConfiguration.setCountryCompliance('USA', US);
    await this.registryService.registerInvestor(investor, generateRandomInvestorId());
    await this.registryService.addWallet(wallet1, investor);
    await this.registryService.setAttribute(investor, attributeType.ACCREDITED, attributeStatus.APPROVED, 0, '');
    await this.registryService.setCountry(investor, 'USA');
    await this.token.issueTokens(wallet1, 100);
  });

  describe('setCountry with an unchanged country', function () {
    it('does not inflate the investor counters and emits no event', async function () {
      assert.equal((await this.complianceService.getUSInvestorsCount()).toString(), '1');

      const { logs } = await this.registryService.setCountry(investor, 'USA');

      assert.equal(logs.length, 0);
      assert.equal((await this.complianceService.getUSInvestorsCount()).toString(), '1');
      assert.equal(await this.registryService.getCountry(investor), 'USA');
    });
  });

  describe('updateInvestor with the EXCHANGE role', function () {
    it('Should register and update the full investor using an account with EXCHANGE permissions', async function () {
      const exchange = oldPlatformWallet;
      const newInvestor = generateRandomInvestorId();
      await this.trustService.setRole(exchange, roles.EXCHANGE);

      await this.registryService.updateInvestor(
        newInvestor,
        generateRandomInvestorId(),
        'USA',
        [wallet2],
        [attributeType.KYC_APPROVED, attributeType.ACCREDITED],
        [attributeStatus.APPROVED, attributeStatus.APPROVED],
        [0, 0],
        { from: exchange },
      );

      assert.equal(await this.registryService.isInvestor(newInvestor), true);
      assert.equal(await this.registryService.getCountry(newInvestor), 'USA');
      assert.equal(await this.registryService.getInvestor(wallet2), newInvestor);
      assert.equal(
        (await this.registryService.getAttributeValue(newInvestor, attributeType.ACCREDITED)).toString(),
        attributeStatus.APPROVED.toString(),
      );

      await this.registryService.removeWallet(wallet2, newInvestor, { from: exchange });
      await this.trustService.removeRole(exchange);
    });

    it('Should revert for an account without a role', async function () {
      await expectRevert(
        this.registryService.updateInvestor(investor, generateRandomInvestorId(), 'USA', [], [], [], [], { from: wallet2 }),
        'Insufficient trust level',
      );
    });
  });

  describe('Wallets holding tokens', function () {
    it('Trying to remove a wallet with balance - should be an error', async function () {
      await expectRevert(
        this.registryService.removeWallet(wallet1, investor),
        'Wallet with positive balance',
      );
    });

    it('Trying to add a new wallet with DSToken balance - should be an error', async function () {
      await this.walletManager.addPlatformWallet(oldPlatformWallet);
      await this.token.issueTokens(oldPlatformWallet, 10);
      await this.walletManager.removeSpecialWallet(oldPlatformWallet);
      await this.registryService.registerInvestor(otherInvestor, generateRandomInvestorId());
      await expectRevert(
        this.registryService.addWallet(oldPlatformWallet, otherInvestor),
        'Wallet with positive balance',
      );
    });

    it('A wallet without balance can still be added and removed', async function () {
      await this.registryService.addWallet(wallet2, otherInvestor);
      await this.registryService.removeWallet(wallet2, otherInvestor);
      assert.equal(await this.registryService.getInvestor(wallet2), '');
    });
  });
});

function generateInvestorId (fullName, birthDay, idNumber) {
  const hashString = `${fullName}${birthDay}${idNumber}`;
  return crypto
    .createHash('sha256')
    .update(hashString)
    .digest('hex');
}

function generateRandomInvestorId () {
  const fullName = generateRandomString();
  const birthDay = generateRandomString();
  const idNumber = generateRandomString();
  const hashString = `${fullName}${birthDay}${idNumber}`;

  return crypto
    .createHash('sha256')
    .update(hashString)
    .digest('hex');
}

function generateCollisionHash (fullName, birthDay) {
  const hashString = `${fullName}${birthDay}`;
  return crypto
    .createHash('sha256')
    .update(hashString)
    .digest('hex');
}

function generateRandomString () {
  return (
    Math.random()
      .toString(36)
      .substring(2, 15) +
    Math.random()
      .toString(36)
      .substring(2, 15)
  );
}
