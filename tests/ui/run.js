// node tests/ui/run.js — opens the admin in a real (headless) browser and clicks through it.
const path = require('path');
const { start } = require('./server');
const specs = ['sturdy.spec.js', 'till.spec.js', 'bigpack.spec.js', 'menu.spec.js', 'care.spec.js', 'counter.spec.js', 'groups.spec.js', 'buying.spec.js'];
(async () => {
  const server = await start(8768);
  let failed = 0;
  for (const s of specs) {
    console.log(`\n== ${s} ==`);
    try { failed += await require(path.join(__dirname, s))('http://localhost:8768'); }
    catch (e) { console.error('  ✗ CRASHED:', e.message); failed++; }
  }
  server.close();
  console.log(failed ? `\n${failed} browser check(s) failed` : '\nAll browser checks passed');
  process.exit(failed ? 1 : 0);
})();
