const {execFileSync} = require('node:child_process');
const fs = require('node:fs');
const files = execFileSync('git', ['ls-files','-z'], {encoding:'utf8'}).split('\0').filter(Boolean);
const findings = [];
for (const file of files) {
  const name = file.split('/').at(-1);
  if ((/^\.env/.test(name) && !/\.example$/.test(name)) || /^\.dev\.vars/.test(name) || /\.(?:pem|key|p12|pfx|jks)$/i.test(name) || /^(?:credentials|service-account[^/]*)\.json$/i.test(name)) findings.push(file);
  if (/^\.env.*\.example$/.test(name) && fs.existsSync(file)) {
    const lines = fs.readFileSync(file,'utf8').split(/\r?\n/);
    for (const line of lines) {
      if (/^\s*#/.test(line)) continue;
      const match = line.match(/^([A-Z_][A-Z_0-9]*)=(.*)$/);
      if (!match || !/(?:SECRET|TOKEN|SERVICE_ROLE|PRIVATE_KEY|PASSWORD)/.test(match[1])) continue;
      const value = match[2].trim();
      if (value && !/^(?:your|sua|seu|change|replace|generate|placeholder|<|\$\{|TODO|xxx|COLE|GERAR|SUBSTITUA)/i.test(value)) findings.push(file+': '+match[1]+' must be an empty placeholder');
    }
  }
}
if (findings.length) { console.error('Unsafe tracked credentials or templates:\n'+findings.join('\n')); process.exit(1); }
console.log('PASS: tracked credential files and secret templates');
