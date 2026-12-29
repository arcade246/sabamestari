// Käynnistää Säbämestarin ilman Claudea: palvelin tähän ikkunaan ja peli selaimeen. Ikkunan sulkeminen lopettaa pelin.
// Valinnat: --portti=5200, --ei-selainta (vain palvelin)
import { execFile, execSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
const port = Number(process.argv.find((a) => a.startsWith('--portti='))?.split('=')[1] ?? 5200), url = `http://localhost:${port}/`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** 'peli' = Säbämestari vastaa, 'muu' = jokin muu ohjelma, null = portti on vapaa. */
const probe = async () => {
  try { const r = await fetch(url, { signal: AbortSignal.timeout(1500) }); return (await r.text()).includes('<title>Säbämestari') ? 'peli' : 'muu'; } catch (e) { return e.name === 'TimeoutError' ? 'muu' : null; }
};
const open = () => { if (!process.argv.includes('--ei-selainta')) execFile('cmd', ['/c', 'start', '', url]); };
/** Ikkuna on pienennetty, joten virhe näytetään omassa ruudussa. */
function fail(text) {
  console.error(text);
  if (!process.argv.includes('--ei-selainta')) try {
    execSync('powershell -NoProfile -Command "Add-Type -AssemblyName System.Windows.Forms; [void][System.Windows.Forms.MessageBox]::Show($env:SABA_VIESTI, \'Säbämestari\')"', { env: { ...process.env, SABA_VIESTI: text } });
  } catch { /* viesti näkyy joka tapauksessa ikkunassa */ }
  process.exit(1);
}

process.title = 'Säbämestari (sulje tämä, kun lopetat)';
const there = await probe();
if (there === 'peli') { open(); await sleep(500); process.exit(0); } // jo käynnissä: avataan vain sivu
if (there === 'muu') fail(`Portti ${port} on toisen ohjelman käytössä, joten peli ei käynnisty.`);
try {
  // Uudessa kansiossa osat voivat puuttua: ne haetaan ja rakennetaan kerran
  if (!existsSync(`${root}node_modules/ws`) || (!existsSync(`${root}dist/index.html`) && !existsSync(`${root}node_modules/vite`))) { console.log('Haetaan pelin osat, tämä tehdään vain kerran...'); execSync('npm ci --no-audit --no-fund', { cwd: root, stdio: 'inherit' }); }
  if (!existsSync(`${root}dist/index.html`)) execSync('npx vite build', { cwd: root, stdio: 'inherit' });
} catch { fail('Pelin osia ei saatu asennettua. Tarkista verkkoyhteys ja yritä uudelleen.'); }
await import('./server/server.ts');
for (let k = 0; k < 40 && (await probe()) !== 'peli'; k++) await sleep(150);
open();
