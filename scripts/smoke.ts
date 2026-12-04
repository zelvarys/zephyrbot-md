const globalState = require('../src/core/globalState');

globalState.initialize();

const registry = require('../src/core/commandRegistry');

registry.loadAll();

const commands = registry.all();
const problems = registry.getProblems();

console.log(`Registered commands: ${commands.length}`);

for (const entry of registry.menuCategories()) {
  console.log(`- ${entry.category}: ${entry.commands.length}`);
}

if (problems.length > 0) {
  console.error('\nProblems:');
  for (const problem of problems) {
    console.error(`- ${problem}`);
  }
  process.exit(1);
}

if (commands.length === 0) {
  console.error('\nNo commands registered.');
  process.exit(1);
}

console.log('\nSmoke check passed.');

export {};
