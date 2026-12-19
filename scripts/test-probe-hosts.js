#!/usr/bin/env node
// The size probe must never touch the user's own network: a page that names an address in any of the
// forms inet_aton and DNS accept gets no request. Plain node can import the module.

process.removeAllListeners('warning');

let failed = 0;
function check(name, cond, extra) {
  if (cond) console.log(`  ok   ${name}`);
  else {
    failed++;
    console.error(`  FAIL ${name}${extra ? ` (${extra})` : ''}`);
  }
}

async function main() {
  const { isProbeable } = await import('../utils/foundSize.ts');

  const allowed = [
    'https://cdn.test/x.mp4',
    'https://example.com/a.mp4',
    'http://sub.example.co.uk/file',
    'https://8.8.8.8/x.mp4',
    'https://user:pw@cdn.test/x.mp4',
    'http://[2606:4700::1111]/x',
    // A Tailscale name is not home by name: Funnel serves it publicly. The tailnet addresses are home.
    'http://nas.tail1234.ts.net/x',
  ];
  for (const url of allowed) {
    check(`probes ${url}`, isProbeable(url) === true);
  }

  const refused = [
    'http://localhost/x',
    'http://localhost./x',
    'http://LOCALHOST/x',
    'http://app.localhost/x',
    'http://nas.local/x',
    'http://printer.lan/x',
    'http://box.internal/x',
    'http://127.0.0.1/x',
    'http://127.1/x',
    'http://127.0.0.1./x',
    'http://0177.0.0.1/x',
    'http://0x7f.0.0.1/x',
    'http://0x7f000001/x',
    'http://2130706433/x',
    'http://0/x',
    'http://10.0.0.2/x',
    'http://172.16.0.1/x',
    'http://172.31.255.255/x',
    'http://192.168.1.4/x',
    'http://192.168.1.1./x',
    'http://169.254.169.254/x',
    'http://100.64.0.1/x',
    'http://0.0.0.0/x',
    'http://224.0.0.1/x',
    'http://%31%32%37.0.0.1/x',
    'http://[::1]/x',
    'http://[::ffff:127.0.0.1]/x',
    'ftp://cdn.test/x.mp4',
    'file:///sdcard/x.mp4',
    'https://intranet/x',
  ];
  for (const url of refused) {
    check(`refuses ${url}`, isProbeable(url) === false);
  }

  if (failed) {
    console.error(`\n${failed} check(s) failed`);
    process.exit(1);
  }
  console.log('\nall checks passed');
}

main();
