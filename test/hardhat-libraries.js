// Hardhat replacement for migrations/2_deploy_libraries.js.
// Truffle linked the libraries during migrations; Hardhat runs no migrations. hardhat-truffle5 also returns a new contract
// class on every artifacts.require(), so links would be lost: cache the classes, then link once before any test runs.
const originalRequire = artifacts.require.bind(artifacts);
const cache = {};
artifacts.require = (name) => cache[name] || (cache[name] = originalRequire(name));

before(async function () {
  const complianceLib = await artifacts.require('ComplianceServiceLibrary').new();
  const tokenLib = await artifacts.require('TokenLibrary').new();
  const partitionsLib = await artifacts.require('TokenPartitionsLibrary').new();
  const compliancePartitionedLib = await artifacts.require('ComplianceServicePartitionedLibrary').new();
  artifacts.require('ComplianceServiceRegulated').link(complianceLib);
  artifacts.require('DSToken').link(tokenLib);
  artifacts.require('ComplianceServiceRegulatedPartitioned').link(compliancePartitionedLib);
  artifacts.require('ComplianceServiceRegulatedPartitioned').link(complianceLib);
  artifacts.require('DSTokenPartitioned').link(tokenLib);
  artifacts.require('DSTokenPartitioned').link(partitionsLib);
});
