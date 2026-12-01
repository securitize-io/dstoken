require('@nomiclabs/hardhat-truffle5');
const fs = require('fs');
// Same funded test accounts Ganache was started with in scripts/test.sh (public test keys, no value).
const accounts = [...fs.readFileSync(__dirname + '/scripts/test.sh', 'utf8').matchAll(/--account="(0x[0-9a-fA-F]{64}),(\d+)"/g)].map((m) => ({ privateKey: m[1], balance: m[2] }));
module.exports = {
  solidity: { version: '0.8.13', settings: { optimizer: { enabled: true, runs: 200 } } },
  networks: { hardhat: { accounts, allowUnlimitedContractSize: true, blockGasLimit: 0xfffffffffff, gas: 30000000 } },
  mocha: { timeout: 600000 },
};
