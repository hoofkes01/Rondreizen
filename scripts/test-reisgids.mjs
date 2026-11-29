// Browsertest voor reisgids.html (npm run test:gids). Vereist Playwright + Chromium.
// Gebruikt geen internet: plaats-, weer- en koersaanroepen worden nagebootst.
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { writeFileSync, mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
const pdfTekst = f => { try { return execFileSync('pdftotext', ['-layout', f, '-'], { encoding: 'utf8' }); } catch { return null; } };
const pdfPaginas = f => (readFileSync(f, 'latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;


// geldige PNG (effen rood) zonder extra pakketten
import { deflateSync } from 'node:zlib';
function maakPng(b, h) {
  const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = buf => { let c = 0xffffffff; for (const x of buf) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const blok = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(b, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const rij = Buffer.concat([Buffer.from([0]), Buffer.from(Array(b).fill([200, 30, 30]).flat())]);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), blok('IHDR', ihdr), blok('IDAT', deflateSync(Buffer.concat(Array(h).fill(rij)))), blok('IEND', Buffer.alloc(0))]);
}

const hier = dirname(fileURLToPath(import.meta.url));
const url = pathToFileURL(join(hier, '..', 'reisgids.html')).href;
let fouten = 0, ok = 0;
const check = (naam, waar, extra = '') => { if (waar) { ok++; console.log('  ok   ' + naam); } else { fouten++; console.log('  FOUT ' + naam + (extra ? ' – ' + extra : '')); } };
const bijna = (a, b) => Math.abs(a - b) < 0.01;

const browser = await chromium.launch({ ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {}), args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
const ctx = await browser.newContext({ viewport: { width: 1100, height: 900 }, acceptDownloads: true, permissions: ['camera', 'clipboard-read', 'clipboard-write'] });
const page = await ctx.newPage();
const hosts = new Set(); page.on('request', r => { try { hosts.add(new URL(r.url()).host); } catch { } });
await ctx.route('https://get-roam.com/**', r => r.fulfill({ body: '<p>Get-Roam</p>', contentType: 'text/html' })); await ctx.route('https://www.discovercars.com/**', r => r.fulfill({ body: '<p>DiscoverCars</p>', contentType: 'text/html' }));
let dialoogTekst = '', promptAntwoord = 'Test';
page.on('dialog', d => { dialoogTekst = d.message(); d.type() === 'prompt' ? d.accept(promptAntwoord) : d.accept(); });
const bevestig = async k => { dialoogTekst = ''; await page.click(`[data-a=bevestig][data-s=${k}]`); await page.waitForTimeout(150); };
const consoleFouten = [];
page.on('pageerror', e => consoleFouten.push('pageerror: ' + e.message));
page.on('console', m => { if (m.type() === 'error' && !/ERR_INTERNET_DISCONNECTED/.test(m.text())) consoleFouten.push('console: ' + m.text()); });
const PLAATSEN = { Lissabon: [38.72, -9.14, 'Europe/Lisbon'], Denver: [39.74, -104.99, 'America/Denver'], 'Santa Fe': [35.69, -105.94, 'America/Denver'], Albuquerque: [35.08, -106.65, 'America/Denver'], Flagstaff: [35.2, -111.65, 'America/Phoenix'], Page: [36.91, -111.46, 'America/Phoenix'], Moab: [38.57, -109.55, 'America/Denver'], 'Salt Lake City': [40.76, -111.89, 'America/Denver'], 'Estes Park': [40.38, -105.52, 'America/Denver'] };
await page.route('https://geocoding-api.open-meteo.com/**', r => { const n = new URL(r.request().url()).searchParams.get('name'); const g = PLAATSEN[n] || PLAATSEN.Lissabon; r.fulfill({ json: { results: [{ name: n, admin1: 'Test', country: 'Testland', latitude: g[0], longitude: g[1], timezone: g[2] }] } }); });
await page.route('https://api.open-meteo.com/**', r => r.fulfill({ json: { timezone: 'Europe/Lisbon', daily: { time: ['x'], temperature_2m_min: [11.2], temperature_2m_max: [19.8], precipitation_sum: [0.4], wind_speed_10m_max: [22] } } }));
await page.route('https://archive-api.open-meteo.com/**', r => r.fulfill({ json: { timezone: 'Europe/Lisbon', daily: { time: ['x'], temperature_2m_min: [8], temperature_2m_max: [15], precipitation_sum: [2], wind_speed_10m_max: [30] } } }));
await page.route('https://api.frankfurter.dev/**', r => r.fulfill({ json: { date: '2026-10-23', rates: { USD: 1.1 } } }));

console.log('Start en demo');
await page.goto(url);
check('pagina laadt met Start-tab', await page.locator('h2:has-text("Welkom")').count() === 1);
await page.click('[data-a=demo]');
check('demo-reis geladen en als DEMO gemarkeerd', (await page.textContent('#app')).includes('DEMO – verzonnen gegevens'));

console.log('Kosten (handmatig nagerekend)');
const k = await page.evaluate(() => { const t = __rr.T(), R = __rr.kostenRegels(t), s = __rr.kostenSom(R); return { R: R.map(x => [x.key.split('-').slice(0, 2).join('-'), x.b]), s }; });
const val = key => k.R.find(x => x[0] === key)?.[1];
check('vlucht 480', val('vlucht') === 480);
check('brandstof naar luchthaven 30 x 2,45 = 73,50', bijna(val('vlucht-brandstof'), 73.5));
check('auto-brandstof 630 km x 6/100 x 1,90 = 71,82', bijna(val('auto-brandstof'), 71.82));
check('hotel Lissabon 2 x 95 + 2 x 15 parkeren = 220', k.R.filter(x => x[0] === 'hotel-' + k.R[0][0].slice(0, 0) || x[0].startsWith('hotel')).some(x => x[1] === 220));
check('hotel Porto 2 x 85 + ontbijt 9 x 2 pers. x 2 nachten = 206', k.R.some(x => x[0].startsWith('hotel') && x[1] === 206));
check('activiteiten 12 x 2 pers. = 24', val('gids-act') === 24);
check('eten 5 dagen x (15+30) x 2 = 450', val('gids-eten') === 450);
check('buffer 10% over bekende bedragen', bijna(val('buffer'), 191.532));
check('totaal bekend = 2.106,85', bijna(k.s.bekend, 2106.852), String(k.s.bekend));
check('4 onbekende extra posten worden niet als 0 geteld', k.s.onb === 4, String(k.s.onb));

console.log('Hotelreviews en tijdzones');
const ho = await page.evaluate(() => { const t = __rr.T(); return t.hotels.lijst.map(h => __rr.hotelOordeel(t, h).s); });
check('hotel 1 (6,7% negatief, beide bronnen >= 25): aanbevolen', ho[0] === 'aanbevolen', ho[0]);
check('hotel 2 (Google 20% negatief): afgewezen, ondanks onvoldoende Booking-data', ho[1] === 'afgewezen', ho[1]);
const onv = await page.evaluate(() => { const t = __rr.T(), h = { ...t.hotels.lijst[0], bN: 10, bNeg: 0 }; const o = __rr.hotelOordeel(t, h); const h2 = { ...h, gN: null }; return [o.s, __rr.hotelOordeel(t, h2).s, __rr.hotelOordeel(t, h2).g.s, __rr.hotelOordeel(t, { ...h, bNeg: null, bN: 50 }).b.s]; });
check('24 reviews of minder = onvoldoende gegevens, niet stilzwijgend goed', onv[0] === 'onvoldoende gegevens', onv[0]);
check('ontbrekende reviewdata = niet verifieerbaar', onv[2] === 'niet verifieerbaar' && onv[3] === 'niet verifieerbaar', onv.join('|'));
const tz = await page.evaluate(() => [__rr.tzOffsetMin('America/Los_Angeles', '2027-03-13'), __rr.tzOffsetMin('America/Los_Angeles', '2027-03-14'), __rr.tzOffsetMin('Europe/Lisbon', '2027-05-10'), __rr.tzOffsetMin('Asia/Kolkata', '2027-05-10')]);
check('tijdzoneverschil neemt zomertijd mee (Los Angeles 13 en 14 maart 2027)', tz[0] === -480 && tz[1] === -420, tz.join(','));
check('Lissabon in mei = +60, Kolkata = +330', tz[2] === 60 && tz[3] === 330);
const wissel = await page.evaluate(() => { const t = __rr.T(); t.dagen[3].tz = 'America/New_York'; return __rr.tzWissel(t, 3); });
check('tijdzonewissel wordt gemeld', /Tijdzonewissel.*5 uur terug/.test(wissel || ''), wissel);
await page.evaluate(() => { __rr.T().dagen[3].tz = 'Europe/Lisbon'; });

console.log('Alle tabbladen, mobiel zonder horizontaal scrollen');
await page.setViewportSize({ width: 375, height: 800 });
for (const t of ['start', 'vlucht', 'auto', 'verblijf', 'gids', 'route', 'dag', 'dagboek', 'kosten', 'boek', 'data']) {
  await page.evaluate(x => { location.hash = x; }, t);
  await page.reload();
  await page.waitForTimeout(150);
  const breed = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  check(`tab ${t}: past op 375 px (${breed[0]} <= ${breed[1]})`, breed[0] <= breed[1] + 1);
}
await page.setViewportSize({ width: 1100, height: 900 });

console.log('Invoer, opslag en verversen');
await page.evaluate(() => { location.hash = 'verblijf'; }); await page.reload();
const vOud = await page.textContent('[data-calc=kosten][data-o=Verblijf]');
await page.fill('#f_hotels_lijst_0_opties_0_prijsB', '100');
const vNieuw = await page.textContent('[data-calc=kosten][data-o=Verblijf]');
check('kostenbox rekent direct mee bij invoer', vOud !== vNieuw && vNieuw.includes('€'), vOud + ' => ' + vNieuw);
await page.waitForTimeout(400); await page.reload();
check('invoer blijft na verversen bestaan', (await page.inputValue('#f_hotels_lijst_0_opties_0_prijsB')) === '100');

console.log('Weer: gemockte bronnen, juiste etikettering');
await page.evaluate(() => { location.hash = 'dag'; }); await page.reload();
await page.click('[data-a=weer]');
await page.waitForTimeout(300);
check('datum ver in de toekomst: geen weer verzonnen', await page.evaluate(() => __rr.T().dagen[0].weer === null));
const wmeld = await page.textContent('#melding'); check('melding legt uit waarom er geen weer is', /geen betrouwbare voorspelling/.test(wmeld), wmeld);
await page.evaluate(() => { const d = __rr.T().dagen[0]; const v = new Date(); d.datum = new Date(v.getTime() + 2 * 864e5).toISOString().slice(0, 10); });
await page.click('[data-a=weer]'); await page.waitForTimeout(300);
check('voorspelling heet voorspelling, met bron en ophaalmoment', await page.evaluate(() => { const w = __rr.T().dagen[0].weer; return w && w.type === 'voorspelling' && w.bron.includes('Forecast') && !!w.opgehaald && w.tmax === 19.8; }));
await page.evaluate(() => { const d = __rr.T().dagen[0]; d.datum = new Date(Date.now() - 40 * 864e5).toISOString().slice(0, 10); });
await page.click('[data-a=weer]'); await page.waitForTimeout(300);
check('verleden: historische analyse, niet als voorspelling', await page.evaluate(() => __rr.T().dagen[0].weer.type === 'historisch'));
await page.evaluate(() => { __rr.T().dagen[0].datum = '2027-05-10'; __rr.T().dagen[0].weer = null; });
const stuk = r => r.abort('internetdisconnected');
await page.route('https://api.open-meteo.com/**', stuk); await page.route('https://geocoding-api.open-meteo.com/**', stuk);
await page.evaluate(() => { const d = __rr.T().dagen[0]; d.datum = new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10); });
await page.click('[data-a=weer]'); await page.waitForTimeout(400);
check('bron onbereikbaar: foutmelding, geen crash, geen gok', await page.evaluate(() => __rr.T().dagen[0].weer === null) && /mislukt/.test(await page.textContent('#melding')), await page.textContent('#melding'));
await page.unroute('https://api.open-meteo.com/**', stuk); await page.unroute('https://geocoding-api.open-meteo.com/**', stuk);
await page.evaluate(() => { __rr.T().dagen[0].datum = '2027-05-10'; });

console.log('Dagboek met foto');
await page.evaluate(() => { location.hash = 'dagboek'; }); await page.reload();
await page.fill('#f_dagen_0_dagboek_tekst', 'Mooie eerste dag in de stad.');
const png = join(mkdtempSync(join(tmpdir(), 'rr-')), 'foto.png');
writeFileSync(png, maakPng(16, 16));
await page.setInputFiles('input[type=file][data-ch=fotoToevoegen]', png);
await page.waitForSelector('img[data-foto]', { state: 'attached' });
await page.fill('input[data-b$=".fotos.0.cap"]', 'Eerste foto');
await page.waitForTimeout(400); await page.reload();
await page.waitForSelector('img[data-foto]', { state: 'attached' }); await page.waitForTimeout(300);
const geladen = await page.evaluate(async () => { const im = document.querySelector('img[data-foto]'); await im.decode().catch(() => { }); return im.naturalWidth; });
check('foto staat na verversen nog in IndexedDB en wordt getoond', geladen > 0, String(geladen));
check('onderschrift bewaard', (await page.inputValue('input[data-b$=".fotos.0.cap"]')) === 'Eerste foto');

console.log('Dagboek ter plaatse: verwijderen en herstellen, verdelen over dagen, camera, actieve herinnering');
await page.click('[data-a=fotoDel]'); await page.waitForTimeout(150);
let ft = await page.evaluate(() => { const b = __rr.T().dagen[0].dagboek; return [b.fotos.length, b.prullenbak.length]; });
check('foto verwijderen zet hem in de prullenbak, zonder bevestigingsvraag', ft.join() === '0,1', ft.join());
check('verwijderde foto’s staan apart met herstel- en wisknop', /Verwijderde foto’s \(1\)/.test(await page.textContent('#app')));
await page.click('summary:has-text("Verwijderde foto")'); await page.click('[data-a=fotoHerstel]'); await page.waitForTimeout(150);
ft = await page.evaluate(() => { const b = __rr.T().dagen[0].dagboek; return [b.fotos.length, b.prullenbak.length, b.fotos[0].cap]; });
check('herstellen brengt de foto terug met zijn onderschrift', ft.join() === '1,0,Eerste foto', ft.join());
await page.setInputFiles('input[type=file][data-ch=fotoToevoegen]', png); await page.waitForFunction(() => __rr.T().dagen[0].dagboek.fotos.length === 2);
const tweede = await page.evaluate(() => __rr.T().dagen[0].dagboek.fotos[1].id);
await page.click('[data-a=fotoDel][data-i="1"]'); await page.waitForTimeout(150); await page.click('summary:has-text("Verwijderde foto")'); await page.click('[data-a=fotoWis]'); await page.waitForTimeout(250);
check('definitief wissen haalt de foto ook uit de opslag van de browser', await page.evaluate(async id => { const b = __rr.T().dagen[0].dagboek; return b.prullenbak.length === 0 && !(await __rr.fotoGet(id)); }, tweede));
const gal = await page.evaluate(async () => {
  const c = document.createElement('canvas'); c.width = c.height = 24; c.getContext('2d').fillRect(0, 0, 24, 24);
  const png = await new Promise(r => c.toBlob(r, 'image/png')), jpg = new Uint8Array(await (await new Promise(r => c.toBlob(r, 'image/jpeg', .8))).arrayBuffer());
  const s = new TextEncoder().encode('2027:05:12 10:00:00\0');
  const tiff = [0x49, 0x49, 0x2A, 0, 8, 0, 0, 0, 1, 0, 0x69, 0x87, 4, 0, 1, 0, 0, 0, 26, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0x03, 0x90, 2, 0, 20, 0, 0, 0, 44, 0, 0, 0, 0, 0, 0, 0, ...s];
  const app1 = new Uint8Array([0xFF, 0xE1, 0, 2 + 6 + tiff.length, 0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff]);
  const metExif = new File([new Uint8Array([0xFF, 0xD8, ...app1, ...jpg.slice(2)])], 'exif.jpg', { type: 'image/jpeg', lastModified: Date.UTC(2020, 0, 1, 12) });
  const f = (naam, jaar, mnd, dag) => new File([png], naam, { type: 'image/png', lastModified: Date.UTC(jaar, mnd, dag, 12) });
  const r = await __rr.verdeelFotos([f('a.png', 2027, 4, 11), f('b.png', 2027, 4, 11), f('c.png', 2027, 4, 13), f('oud.png', 2020, 0, 1), metExif], 4);
  return { r, n: __rr.T().dagen.map(d => d.dagboek.fotos.length) };
});
check('galerij: foto’s worden over de dagen verdeeld op opnamedatum (11 mei x2, 13 mei x1), EXIF-datum gaat voor (12 mei), zonder datum naar de gekozen dag', gal.n.join() === '1,2,1,1,1' && gal.r.n === 5 && gal.r.zonder === 1, JSON.stringify(gal));
await page.reload(); await page.waitForSelector('[data-a=cameraOpen]');
await page.click('[data-a=cameraOpen]');
await page.waitForFunction(() => { const v = document.querySelector('#camV'); return v && v.videoWidth > 0; }, null, { timeout: 15000 });
await page.click('#camKnop'); await page.waitForTimeout(400); await page.click('#camKnop'); await page.waitForFunction(() => document.querySelector('#camN').textContent === '2');
await page.click('#camSluit'); await page.waitForTimeout(300);
check('camera: elke foto wordt direct bewaard (2 foto’s extra bij dag 1), scherm sluit netjes', await page.evaluate(() => __rr.T().dagen[0].dagboek.fotos.length === 3 && !document.querySelector('#cam')));
await page.evaluate(() => { localStorage.setItem('rr_herinnering_uur', '0'); const d = __rr.T().dagen[2]; window.__oud = d.datum; d.datum = new Intl.DateTimeFormat('sv-SE').format(new Date()); d.tz = ''; d.dagboek.fotos = []; __rr.opslaan(); });
await page.evaluate(() => { location.hash = 'start'; }); await page.reload();
check('actief vragen: banner als het dagboek van vandaag nog leeg is', /Het dagboek van vandaag \(dag 3/.test(await page.textContent('#app')) && /nog leeg/.test(await page.textContent('#app')));
await page.click('[data-a=dagboekVandaag]');
const kaart = await page.textContent('#app');
check('de dagpagina stelt de dagboekvragen (hoogtepunt, wat deden jullie, eten en drinken, weer, onthouden)', (await page.textContent('#tabs .act')).includes('Onderweg') && /Dagboek van vandaag/.test(kaart) && /hoogtepunt van deze dag/.test(kaart) && /gegeten of gedronken/.test(kaart) && /Hoe was het weer/.test(kaart));
await page.fill('#f_dagen_2_dagboek_hoogtepunt', 'Zwemmen in zee'); await page.waitForTimeout(100);
await page.evaluate(() => { location.hash = 'start'; }); await page.reload();
check('na een invulling verdwijnt de herinnering', !/dagboek van vandaag \(dag 3/.test(await page.textContent('#app')));
await page.evaluate(() => { __rr.T().dagen[2].datum = window.__oud; __rr.T().dagen[2].dagboek.hoogtepunt = ''; localStorage.removeItem('rr_herinnering_uur'); __rr.opslaan(); });

console.log('Reisboek, PDF en back-up');
await page.evaluate(() => { location.hash = 'boek'; }); await page.reload();
await page.waitForSelector('#boekUit .voorblad');
await page.waitForTimeout(300);
const boek = await page.textContent('#boekUit');
for (const s of ['REISBOEK', 'Route in één oogopslag', 'Kostenoverzicht', 'Voorbereiding', 'Hotelbeoordeling', 'Dag 1 ·', 'Dag 5 ·', 'Mooie eerste dag', 'Eerste foto', 'Bronnen, peildata']) check(`reisboek bevat "${s}"`, boek.includes(s));
check('boekingsnummers staan standaard NIET in het reisboek', !(await page.evaluate(() => __rr.T().boek.refs)));
check('onbekende bedragen staan als "nog in te vullen"', boek.includes('nog in te vullen'));
const pdf = join(mkdtempSync(join(tmpdir(), 'rr-')), 'boek.pdf');
await page.emulateMedia({ media: 'print' });
await page.pdf({ path: pdf, format: 'A4', printBackground: true, margin: { top: '14mm', bottom: '14mm', left: '12mm', right: '12mm' } });
const printKop = await page.evaluate(() => getComputedStyle(document.querySelector('header.top')).display);
await page.emulateMedia({ media: 'screen' });
const pb = readFileSync(pdf, 'latin1'); const paginas = (pb.match(/\/Type\s*\/Page[^s]/g) || []).length;
check(`PDF heeft meerdere A4-pagina's (voorblad + secties + 5 dagen): ${paginas}`, paginas >= 9, String(paginas));
console.log('  (pdf: ' + pdf + ')');
check('in printweergave verdwijnt de menubalk', printKop === 'none', printKop);
console.log('Afdrukken per blad en per onderdeel van het reisboek');
const dir = mkdtempSync(join(tmpdir(), 'rr-blad-'));
const koppen = { start: 'Welkom', vlucht: '1 Vlucht', auto: '2 Autohuur', verblijf: '3 Hotels', gids: 'Reisgidsintake', route: 'Route in één oogopslag', dag: 'Dag 1', dagboek: 'Dagboek', kosten: 'Kostenoverzicht', data: 'Gegevens, back-up' };
for (const [k, kop] of Object.entries(koppen)) {
  await page.evaluate(x => { location.hash = x; }, k); await page.reload(); await page.waitForTimeout(250);
  await page.evaluate(() => { window.__stop = __rr.bereidPrint(); });
  await page.emulateMedia({ media: 'print' }); const f = join(dir, k + '.pdf'); await page.pdf({ path: f, format: 'A4', printBackground: true }); await page.emulateMedia({ media: 'screen' });
  await page.evaluate(() => window.__stop());
  const tx = pdfTekst(f);
  check(`blad "${k}" apart als PDF (${pdfPaginas(f)} p.)${tx ? '' : ' [geen pdftotext: tekst niet gecontroleerd]'}`, pdfPaginas(f) >= 1 && (!tx || (tx.includes(kop) && !tx.includes('Rondreis reisgids') && !/Ik bevestig stap/.test(tx))), tx ? tx.slice(0, 120) : '');
}
const vt = pdfTekst(join(dir, 'vlucht.pdf'));
if (vt) check('ingevulde velden staan als tekst in de PDF van een blad (luchthaven AMS, Lissabon)', /AMS/.test(vt) && /LIS/.test(vt) && !/<input/.test(vt));
await page.evaluate(() => { location.hash = 'boek'; }); await page.reload(); await page.waitForSelector('#boekUit .voorblad'); await page.waitForTimeout(300);
const opts = await page.evaluate(() => [...document.querySelectorAll('#boekDeel option')].map(o => o.value));
check('reisboek heeft een keuze voor elk onderdeel (voorblad, uitgangspunten, route, kosten, hotels, dagen, bronnen)', ['alles', 'voorblad', 'intake', 'route', 'kosten', 'hotels', 'dag1', 'dag5', 'bronnen'].every(x => opts.includes(x)), opts.join());
for (const [id, wel, niet] of [['route', 'Route in één oogopslag', 'Kostenoverzicht'], ['kosten', 'Kostenoverzicht', 'Route in één oogopslag'], ['dag2', 'Dag 2', 'Dag 3'], ['intake', 'Uitgangspunten', 'Dag 1']]) {
  await page.evaluate(x => { window.__stop = __rr.kiesBoekDeel(x); }, id);
  await page.emulateMedia({ media: 'print' }); const f = join(dir, 'deel-' + id + '.pdf'); await page.pdf({ path: f, format: 'A4', printBackground: true }); await page.emulateMedia({ media: 'screen' });
  await page.evaluate(() => window.__stop());
  const tx = pdfTekst(f);
  check(`reisboek-onderdeel "${id}" apart als PDF`, pdfPaginas(f) >= 1 && pdfPaginas(f) <= 2 && (!tx || (tx.includes(wel) && !tx.includes(niet))), (tx || '').slice(0, 100));
}
check('na het afdrukken is het volledige reisboek weer zichtbaar', await page.evaluate(() => !document.querySelector('#boekUit').classList.contains('deelprint') && !document.querySelector('#printBlad')));
console.log('Reisverslag (na afloop): dagboek en foto\u2019s tot een compleet verhaal');
await page.evaluate(() => { __rr.T().dagen[0].dagboek.hoogtepunt = 'Zonsondergang aan de rivier'; __rr.T().dagen[0].dagboek.favorieten = 'Pastelaria in de oude stad'; __rr.opslaan(); });
await page.evaluate(() => { location.hash = 'boek'; }); await page.reload(); await page.waitForSelector('#boekUit .voorblad');
await page.selectOption('#f_boek_modus', 'verslag');
await page.fill('#f_verslag_titel', 'Onze reis door Portugal'); await page.fill('#f_verslag_voorwoord', 'Dit is het verhaal van onze reis.\n\nWat een avontuur.'); await page.fill('#f_verslag_nawoord', 'Tot de volgende keer.');
await page.selectOption('#f_verslag_omslag', { index: 1 }); await page.waitForTimeout(500);
const vtxt = await page.textContent('#boekUit');
for (const s of ['REISVERSLAG', 'Onze reis door Portugal', 'Voorwoord', 'Dit is het verhaal', 'De reis in cijfers', 'De route', 'Hoogtepunten en favorieten', 'Zonsondergang aan de rivier', 'Pastelaria', 'Mooie eerste dag in de stad.', 'Eerste foto', 'Wat het kostte', 'Nawoord', 'Tot de volgende keer']) check(`reisverslag bevat "${s}"`, vtxt.includes(s));
check('reisverslag bevat geen planningsonderdelen (voorbereiding, hotelbeoordeling, bronnen)', !/Hotelbeoordeling|Voorbereiding|Bronnen, peildata/.test(vtxt));
check('omslagfoto en dagfoto staan erin', (await page.locator('#boekUit img').count()) >= 2 && await page.evaluate(() => document.querySelector('#boekUit').classList.contains('verslag')));
const dlV = page.waitForEvent('download'); await page.click('[data-a=boekHTML]'); const dv = readFileSync(await (await dlV).path(), 'utf8');
check('verslag als één HTML-bestand: foto\u2019s ingebed, werkt zonder app', /REISVERSLAG/.test(dv) && /data:image\/jpeg;base64/.test(dv) && /class="boek verslag"/.test(dv) && !/<script/.test(dv));
for (const [id, wel] of [['dag1', 'Zonsondergang'], ['voorwoord', 'Dit is het verhaal'], ['cijfers', 'De reis in cijfers']]) {
  await page.evaluate(x => { window.__stop = __rr.kiesBoekDeel(x); }, id); await page.emulateMedia({ media: 'print' });
  const f = join(dir, 'verslag-' + id + '.pdf'); await page.pdf({ path: f, format: 'A4', printBackground: true }); await page.emulateMedia({ media: 'screen' }); await page.evaluate(() => window.__stop());
  const tx = pdfTekst(f); check(`verslag-onderdeel "${id}" apart als PDF`, pdfPaginas(f) >= 1 && pdfPaginas(f) <= 2 && (!tx || (tx.includes(wel) && !tx.includes('Nawoord'))), (tx || '').slice(0, 80));
}
await page.selectOption('#f_boek_modus', 'gids');
const [dl] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => { location.hash = 'data'; }).then(() => page.reload()).then(() => page.click('[data-a=export][data-f="1"]'))]);
const backup = JSON.parse(readFileSync(await dl.path(), 'utf8'));
check('back-up bevat reis en foto', Object.keys(backup.reizen).length === 1 && Object.keys(backup.fotos).length >= 1);

console.log('Meer reizen en verwijderen');
await page.evaluate(() => { location.hash = 'start'; }); await page.reload();
promptAntwoord = 'Tweede reis';
await page.click('[data-a=nieuw]');
check('tweede reis aangemaakt en gekozen', await page.evaluate(() => Object.keys(__rr.DB().reizen).length === 2 && __rr.T().naam === 'Tweede reis'));
const leeg = await page.evaluate(() => { const t = __rr.T(), R = __rr.kostenRegels(t); return [__rr.kostenSom(R).bekend, R.some(x => x.b === 0)]; });
check('lege reis: geen bedragen verzonnen (geen € 0-posten behalve eigen invoer)', leeg[1] === false, JSON.stringify(leeg));


console.log('Nieuwe vluchtflow: zoekopdracht, gekozen vlucht, data, auto en nachten');
check('nieuwe reis start met vaste voorkeuren: 4 vertrekluchthavens, 21 tot 25 dagen, max 14 uur', await page.evaluate(() => { const v = __rr.T().vlucht; return v.zoekVan === 'FRA, DUS, AMS, BRU' && v.dagenMin === 21 && v.dagenMax === 25 && v.maxUren === 14; }));
await page.evaluate(() => { __rr.T().vlucht.zoekVan = ''; }); await page.reload(); await page.click('[data-t=vlucht]');
for (const k of ['auto', 'verblijf', 'route']) { await page.click(`[data-t=${k}]`, { force: true }); }
check('latere stappen zijn vergrendeld zolang stap 1 niet is bevestigd', (await page.textContent('#tabs .act')).includes('1 Vlucht') && /Bevestig eerst stap 1/.test(await page.textContent('#melding')));
check('vergrendelde tabbladen zijn zichtbaar gemarkeerd (2 stappen en 5 onderdelen van de reisgids)', (await page.locator('#tabs button.slot').count()) === 7);
for (const x of ['ams', 'DUS', 'FRA', 'BRU']) { await page.fill('#in_zoekVan', x); await page.click('[data-a=luchthavenToe][data-f=zoekVan]'); }
for (const x of ['DEN', 'COS']) { await page.fill('#in_zoekNaar', x); await page.click('[data-a=luchthavenToe][data-f=zoekNaar]'); }
await page.fill('#f_vlucht_maandVan', '2027-03'); await page.fill('#f_vlucht_maandTot', '2027-05');
await page.fill('#f_vlucht_dagenMin', '21'); await page.fill('#f_vlucht_dagenMax', '25');
const roam = await page.textContent('[data-calc=roam]');
check('zoekopdracht toont meerdere vertrek- en aankomstluchthavens (hoofdletters)', roam.includes('AMS, DUS, FRA, BRU') && roam.includes('DEN, COS'), roam.slice(0, 200));
check('zoekperiode: eerste dag van beginmaand en laatste dag van eindmaand', roam.includes('2027-03-01') && roam.includes('2027-05-31'));
check('aantal dagen min en max in de zoekopdracht', /min[\s\S]*21[\s\S]*max[\s\S]*25/.test(roam));
check('link naar Get-Roam flexible search aanwezig', (await page.getAttribute('[data-calc=roam] a.knop', 'href')) === 'https://get-roam.com/flexible-search');
check('zonder gekozen vlucht: geen reisdata', (await page.textContent('[data-calc=reisdatums]')).includes('Nog geen reisdata'));
await page.fill('#f_vlucht_van', 'AMS'); await page.fill('#f_vlucht_naar', 'DEN');
await page.fill('#f_vlucht_heenDatum', '2027-04-02'); await page.fill('#f_vlucht_heenAankomstDatum', '2027-04-03'); await page.fill('#f_vlucht_terugDatum', '2027-04-26');
const rd = await page.evaluate(() => { const t = __rr.T(); return [t.reis.vertrek, t.reis.terug, t.auto.ophaalDatum, t.auto.inleverDatum, t.auto.ophaalPlaats]; });
check('reisdata = aankomstdatum heen t/m terugvlucht; auto neemt data en plaats over', rd.join('|') === '2027-04-03|2027-04-26|2027-04-03|2027-04-26|DEN', rd.join('|'));
check('aantal nachten (23) staat bij de vlucht', (await page.textContent('[data-calc=reisdatums]')).includes('23 nachten'));
const chk = await page.textContent('[data-calc=vluchtCheck]');
check('verblijf van 24 dagen valt binnen 21-25: geen melding over duur', !/korter dan|langer dan/.test(chk), chk);
await page.fill('#f_vlucht_terugDatum', '2027-05-30');
check('te lang verblijf wordt gemeld', /langer dan uw maximum/.test(await page.textContent('[data-calc=vluchtCheck]')));
await page.fill('#f_vlucht_terugDatum', '2027-04-26');
await page.fill('#f_vlucht_heenAankomst', '23:30'); await page.fill('#f_vlucht_terugVertrek', '06:00');
const at = await page.evaluate(() => { const a = __rr.T().auto; return [a.ophaalDatum, a.ophaalTijd, a.inleverDatum, a.inleverTijd]; });
check('ophalen = aankomst 23:30 + 60 min = 00:30 volgende dag; inleveren = 06:00 - 180 min = 03:00', at.join() === '2027-04-04,00:30,2027-04-26,03:00', at.join());
await bevestig('vlucht');
check('bevestigen met ontbrekende gegevens vraagt eerst toestemming en noemt wat ontbreekt', /ontbreekt nog/.test(dialoogTekst) && /prijs/.test(dialoogTekst), dialoogTekst);
check('na uw bevestiging opent stap 2 en is stap 1 gemarkeerd', (await page.textContent('#tabs .act')).includes('2 Auto') && (await page.textContent('#tabs')).includes('✔ 1 Vlucht'));
await page.click('[data-t=verblijf]', { force: true });
check('stap 3 (Hotels) blijft dicht tot stap 2 (Auto) is bevestigd', /Bevestig eerst stap 2/.test(await page.textContent('#melding')) && (await page.textContent('#tabs .act')).includes('2 Auto'));
check('huurperiode wordt niet gevraagd: geen invulvelden voor datum en tijd zolang u niet afwijkt', await page.evaluate(() => !document.querySelector('#f_auto_ophaalDatum') && !document.querySelector('#f_auto_inleverTijd') && !!document.querySelector('#f_auto_afwijkend')));
const tijden = await page.textContent('[data-calc=autoTijden]');
check('huurperiode 530,5 uur = 23 dagen van 24 uur', /23 dag\(en\)/.test(tijden), tijden.slice(0, 300));
check('voorlopig-melding zolang de vlucht niet als geboekt staat', /nog niet als geboekt/.test(tijden));
const dc = await page.textContent('[data-calc=dcZoek]');
check('DiscoverCars-velden: locatie, datum/tijd en zelfde plek terug', dc.includes('Sun, Apr 4, 2027') && dc.includes('00:30') && dc.includes('DEN') && /Return car in same location[\s\S]*ja/.test(dc), dc.slice(0, 300));
check('standaard volledige verzekering gewenst, met uitleg over vergoedingspolis en borg', /Volledige verzekering gewenst/.test(dc) && /vergoedingspolis/.test(dc) && /borg blijft/.test(dc));
check('link naar DiscoverCars zonder tracking-parameter', (await page.getAttribute('[data-calc=dcZoek] a.knop', 'href')) === 'https://www.discovercars.com/');
await page.check('#f_auto_afwijkend');
await page.fill('#f_auto_ophaalTijd', '12:00');
await page.click('[data-t=vlucht]'); await page.fill('#f_vlucht_heenAankomst', '22:00');
check('wijziging na bevestiging vraagt om opnieuw bevestigen', /Bevestig stap 1 opnieuw/.test(await page.textContent('[data-calc=stapbalk]')));
const hand = await page.evaluate(() => __rr.T().auto.ophaalTijd);
check('zelf aangepaste ophaaltijd wordt niet overschreven door de vlucht', hand === '12:00', hand);
await page.fill('#f_vlucht_heenAankomst', '09:25');
await page.evaluate(() => { const a = __rr.T().auto; a.ophaalTijd = '10:25'; a.ophaalDatum = '2027-04-03'; });
await page.fill('#f_vlucht_prijs', '600'); await page.selectOption('#f_vlucht_prijsValuta', 'USD');
let vl = await page.evaluate(() => __rr.kostenRegels(__rr.T()).find(x => x.key === 'vlucht'));
check('prijs zonder "per persoon/groep" telt niet mee en is niet 0', vl.b === null && /per persoon of voor de hele groep/.test(vl.opm), JSON.stringify(vl));
await page.selectOption('#f_vlucht_prijsPer', 'pp');
vl = await page.evaluate(() => __rr.kostenRegels(__rr.T()).find(x => x.key === 'vlucht'));
check('dollarprijs zonder koers telt niet mee', vl.b === null && /koers/.test(vl.opm), JSON.stringify(vl));
await page.click('[data-a=koersVlucht]'); await page.waitForTimeout(400);
vl = await page.evaluate(() => __rr.kostenRegels(__rr.T()).find(x => x.key === 'vlucht'));
check('600 USD p.p. met koers 1,1 voor 2 pers. = 1.090,91 EUR', vl.b !== null && Math.abs(vl.b - 600 / 1.1 * 2) < 0.01, JSON.stringify(vl));
await page.click('[data-t=auto]');
await bevestig('auto');
check('stap 3 (Hotels) opent pas na bevestiging van de auto, en de reisgids blijft nog dicht', (await page.textContent('#tabs .act')).includes('3 Hotels'));
await page.click('[data-t=dag]', { force: true });
check('de interactieve reisgids is nog dicht zolang de hotels niet zijn bevestigd', /Bevestig eerst stap 3 \(Hotels\)/.test(await page.textContent('#melding')) && (await page.textContent('#tabs .act')).includes('3 Hotels'));

console.log('Stap 4: hotelcriteria, patroon 2/3/4 nachten, rondreisvoorstel, 3 hotels per verblijf');
const crit = await page.evaluate(() => __rr.T().hotels.crit);
check('standaardcriteria: max 100, uitzondering 135, Booking 8, Google 4, 25 reviews, 10% slecht, ontbijt/parkeren/wifi/badkamer/wijk ja', crit.maxPrijs === 100 && crit.maxUitz === 135 && crit.minBooking === 8 && crit.minGoogle === 4 && crit.minReviews === 25 && crit.maxNegPct === 10 && ['ontbijt', 'parkeren', 'wifi', 'badkamer', 'wijk'].every(k => crit[k] === 'ja'), JSON.stringify(crit));
await page.fill('#f_route_n2', '1'); await page.fill('#f_route_n3', '1'); await page.fill('#f_route_n4', '1');
let pc = await page.textContent('[data-calc=patroonCheck]');
check('patroon 1x2+1x3+1x4 = 9 nachten tegen 23: verschil en uitleg', /9 nachten/.test(pc) && /verschil \+14/.test(pc) && /niet precies te maken/.test(pc), pc.slice(0, 300));
await page.fill('#f_route_n3', '3'); await page.fill('#f_route_n4', '3');
pc = await page.textContent('[data-calc=patroonCheck]');
check('patroon 1x2+3x3+3x4 = 23 nachten klopt', /23 nachten[^.]*: klopt/.test(pc) || /klopt/.test(pc), pc.slice(0, 200));
await page.click('[data-a=patroonRijen]');
const rijen = await page.evaluate(() => __rr.T().stops.map(x => x.nachten));
check('7 lege plaatsen aangemaakt met nachten 2,3,3,3,4,4,4', rijen.join() === '2,3,3,3,4,4,4', rijen.join());
await page.fill('#f_route_n1', '1'); await page.click('[data-a=patroonRijen]');
check('1 nacht komt ook voor: patroon met 1 nacht maakt een rij van 1 nacht', (await page.evaluate(() => __rr.T().stops.map(x => x.nachten))).join() === '1,2,3,3,3,4,4,4');
await page.fill('#f_route_n1', ''); await page.click('[data-a=patroonRijen]');
const namen = ['Santa Fe', 'Albuquerque', 'Flagstaff', 'Page', 'Moab', 'Salt Lake City', 'Estes Park'];
for (let i = 0; i < 7; i++) await page.fill(`input[data-b="stops.${i}.plaats"]`, namen[i]);
await page.fill('#f_reis_startplaats', 'Denver'); await page.fill('#f_gids_maxKm', '400');
pc = await page.textContent('[data-calc=patroonCheck]');
check('plaatsen tellen op tot 23 van 23 nachten', /23 van 23 nachten/.test(pc) && /alles verdeeld/.test(pc), pc.slice(0, 400));
await page.click('[data-a=geoStops]'); await page.waitForTimeout(600);
check('locaties van alle plaatsen en begin/eind gevonden', await page.evaluate(() => __rr.T().stops.every(x => x.geo) && !!__rr.T().route.start && !!__rr.T().route.eind));
const vs = await page.evaluate(() => { const t = __rr.T(), v = __rr.voorstelVolgorde(t), hu = __rr.routeScore(t, t.stops, t.route.start, t.route.eind, 400); return { voorstel: v.km, huidig: hu.km, vOver: v.over, hOver: hu.over, n: v.order.length }; });
check('voorstel bevat alle 7 plaatsen en is niet langer dan de ingevoerde volgorde', vs.n === 7 && vs.voorstel <= vs.huidig + 1e-6 && vs.vOver <= vs.hOver, JSON.stringify(vs));
const rv = await page.textContent('[data-calc=routeVoorstel]');
check('routevoorstel toont ritten met km, rijtijd en daglimiet, met schattingsvoorbehoud', /Voorgestelde volgorde/.test(rv) && /km \(schatting\)/.test(rv) && /geen routeberekening/.test(rv), rv.slice(0, 200));
check('overzichtskaart met begin, eind en plaatsen', (await page.locator('[data-calc=routeKaart] svg').count()) === 1 && /Denver/.test(await page.textContent('[data-calc=routeKaart]')));
await page.click('[data-a=voorstelOvernemen]');
const nieuweVolgorde = await page.evaluate(() => __rr.T().stops.map(x => x.plaats));
const verwacht = await page.evaluate(() => __rr.voorstelVolgorde(__rr.T()).order.map(x => x.plaats));
check('voorgestelde volgorde is overgenomen', nieuweVolgorde.join() === verwacht.join(), nieuweVolgorde.join());
await page.fill('input[data-b="stops.0.nachten"]', String(await page.evaluate(() => __rr.T().stops[0].nachten - 1)));
await page.click('[data-a=stopsNaarDagen]'); await page.waitForTimeout(300);
check('verdeling die niet klopt maakt geen dagen aan', await page.evaluate(() => __rr.T().dagen.length === 0), await page.textContent('#melding'));
await page.fill('input[data-b="stops.0.nachten"]', String(await page.evaluate(() => __rr.T().stops[0].nachten + 1)));
await page.click('[data-a=stopsNaarDagen]'); await page.waitForTimeout(500);
const dg = await page.evaluate(() => { const t = __rr.T(); const sl = t.hotels.lijst; return { n: t.dagen.length, eerste: [t.dagen[0].datum, t.dagen[0].type], laatste: [t.dagen.at(-1).datum, t.dagen.at(-1).type], stays: sl.length, opties: sl.every(h => h.opties.length === 3), aaneen: sl.every((h, i) => i === 0 ? h.van === '2027-04-03' : h.van === sl[i - 1].tot) && sl.at(-1).tot === '2027-04-26', rijdagKm: t.dagen.filter(d => d.type === 'rijdag').every(d => d.km > 0 && d.uren > 0), geschat: t.dagen.some(d => d.kmGeschat), tz: t.dagen.every(d => d.tz) }; });
check('24 dagen van 3 t/m 26 april, 7 verblijven aaneengesloten met elk 3 hotelopties', dg.n === 24 && dg.eerste.join() === '2027-04-03,aankomst' && dg.laatste.join() === '2027-04-26,vertrek' && dg.stays === 7 && dg.opties && dg.aaneen, JSON.stringify(dg));
check('rijdagen krijgen geschatte km en rijtijd; tijdzones uit de locaties', dg.rijdagKm && dg.geschat && dg.tz, JSON.stringify(dg));

// hotels: toets en bevestiging per verblijf
const H = '#f_hotels_lijst_0_opties_0_';
await page.fill(H + 'naam', 'Hotel A'); await page.fill(H + 'adres', '123 Main Street'); await page.fill(H + 'prijsB', '160');
let lp = await page.evaluate(() => { const t = __rr.T(), st = t.hotels.lijst[0], x = __rr.hotelToets(t, st.opties[0], st); return x.C.find(c => c.label === 'Laagste prijs').s; });
check('prijs bij slechts 1 van de 3 bronnen: laagste prijs nog onbekend', lp === 'o', lp);
let ht = await page.evaluate(() => { const t = __rr.T(), st = t.hotels.lijst[0], x = __rr.hotelToets(t, st.opties[0], st); return { f: x.f, prijs: x.C[0].s }; });
check('160 per nacht is boven het absolute maximum van 135: voldoet niet', ht.f >= 1 && ht.prijs === 'f', JSON.stringify(ht));
check('knop bevestigen is geblokkeerd bij een hotel dat niet voldoet', await page.locator('[data-a=bevestigHotel][data-i="0"][data-k="0"]').isDisabled());
await page.fill(H + 'prijsB', '120');
ht = await page.evaluate(() => { const t = __rr.T(), st = t.hotels.lijst[0]; return __rr.hotelToets(t, st.opties[0], st).C[0]; });
check('120 per nacht: alleen met bevestigde uitzondering', ht.s === 'l' && /uitzondering/.test(ht.tekst), JSON.stringify(ht));
await page.click('[data-a=bevestigHotel][data-i="0"][data-k="0"]'); await page.waitForTimeout(150);
check('zonder uitzondering kan het hotel van 120 niet worden bevestigd', await page.evaluate(() => !__rr.T().hotels.lijst[0].bevestigd) && /uitzondering/.test(await page.textContent('#melding')));
await page.check('#f_hotels_lijst_0_uitzondering');
await page.fill(H + 'prijsA', '125'); await page.fill(H + 'prijsH', '130');
const low = await page.evaluate(() => { const o = __rr.T().hotels.lijst[0].opties[0]; return [o.prijs, o.bron]; });
check('laagste prijs van Booking.com (120), Agoda.com (125) en hotelwebsite (130) = 120 bij Booking.com', low.join() === '120,Booking.com', low.join());
await page.selectOption(H + 'annulerenGratis', 'nee');
ht = await page.evaluate(() => { const t = __rr.T(), st = t.hotels.lijst[0], x = __rr.hotelToets(t, st.opties[0], st); return x.C.find(c => c.label === 'Gratis annuleren'); });
check('hotel dat niet gratis annuleerbaar is voldoet niet', ht.s === 'f' && /annuleerbaar/.test(ht.tekst), JSON.stringify(ht));
await page.selectOption(H + 'annulerenGratis', 'ja'); await page.fill(H + 'annuleerTot', '2027-03-20');
for (const [id, v] of [['bScore', '8.5'], ['gScore', '4.3'], ['bN', '100'], ['bNeg', '5'], ['gN', '100'], ['gNeg', '5'], ['afstandCentrum', '1']]) await page.fill(H + id, v);
await page.selectOption(H + 'ontbijt', 'ja'); await page.selectOption(H + 'parkeren', 'gratis'); await page.selectOption(H + 'wifi', 'ja'); await page.selectOption(H + 'badkamer', 'eigen'); await page.selectOption(H + 'wijk', 'goed'); await page.selectOption(H + 'rustig', 'rustig'); await page.selectOption(H + 'veilig', 'geen');
ht = await page.evaluate(() => { const t = __rr.T(), st = t.hotels.lijst[0], x = __rr.hotelToets(t, st.opties[0], st); return { k: x.k, f: x.f, l: x.l, labels: x.C.map(c => c.label) }; });
check('alle criteria ok (prijs, waardering, reviews, ontbijt, parkeren, wifi, badkamer, veiligheid, wijk)', ht.k === 'g' && ['Prijs', 'Gratis annuleren', 'Laagste prijs', 'Waardering', 'Slechte reviews', 'Ontbijt', 'Parkeren', 'Wifi', 'Geluid', 'Eigen badkamer', 'Veiligheid', 'Wijk'].every(l => ht.labels.includes(l)), JSON.stringify(ht));
await page.click('[data-a=bevestigHotel][data-i="0"][data-k="0"]'); await page.waitForTimeout(200);
const bv = await page.evaluate(() => { const st = __rr.T().hotels.lijst[0]; return [st.bevestigd, st.naam, st.gekozen, st.prijs]; });
check('hotel bevestigd: naam en prijs staan bij het verblijf', bv.join() === 'true,Hotel A,0,120', bv.join());
const ban = await page.textContent('section.card:has(h2:has-text("Verblijf 1")) .banner');
check('na bevestiging staat het adres op de pagina', /Adres:\s*123 Main Street/.test(ban), ban.slice(0, 200));
check('na bevestiging staat tot wanneer gratis annuleren kan, met opdracht om opnieuw te zoeken', /Gratis annuleren:\s*tot en met/.test(ban) && /opnieuw/.test(ban), ban.slice(0, 400));
await page.setInputFiles('input[type=file][data-ch=hotelFoto][data-i="0"][data-k="0"]', png); await page.waitForSelector('.banner img[data-foto]', { state: 'attached' }); await page.waitForTimeout(300);
check('na bevestiging staat de foto van het hotel op de pagina', (await page.locator('.banner img[data-foto]').count()) === 1 && await page.evaluate(() => !!__rr.T().hotels.lijst[0].foto));
await bevestig('verblijf');
check('na bevestiging van de hotels opent de interactieve reisgids', (await page.locator('#tabs button.slot').count()) === 0 && /Alle drie de stappen/.test(await page.textContent('#melding')));
await page.click('[data-t=dag]'); await page.waitForTimeout(300);
const dagh = await page.textContent('#app');
check('dagpagina toont hotel, adres en foto', /Hotel A/.test(dagh) && /123 Main Street/.test(dagh) && (await page.locator('img[data-foto]').count()) === 1);
await page.click('[data-t=verblijf]');
await page.fill(H + 'prijsA', '110');
const syn = await page.evaluate(() => { const st = __rr.T().hotels.lijst[0]; return [st.prijs, st.bron]; });
check('wijziging van het gekozen hotel werkt direct door (laagste prijs nu Agoda.com, 110)', syn.join() === '110,Agoda.com', syn.join());
const opt = await page.evaluate(() => { const t = __rr.T(), st = t.hotels.lijst[0], o = Object.assign(st.opties[1], { naam: 'Hotel B', prijs: 90, bScore: 8.2, gScore: 4.1, bN: 100, bNeg: 20, gN: 100, gNeg: 5, ontbijt: 'ja', parkeren: 'gratis', wifi: 'ja', badkamer: 'eigen', wijk: 'goed', veilig: 'geen' }); const o2 = Object.assign(st.opties[2], { naam: 'Hotel C', prijs: 80, bScore: 8.1, gScore: 4.2, bN: 100, bNeg: 3, gN: 100, gNeg: 3, ontbijt: 'ja', parkeren: 'gratis', wifi: 'ja', badkamer: 'gedeeld', wijk: 'goed', veilig: 'onvoldoende' }); return [__rr.hotelToets(t, o, st).C.find(c => c.label === 'Slechte reviews').s, __rr.hotelToets(t, o2, st).C.filter(c => c.s === 'f').map(c => c.label), __rr.hotelToets(t, o2, st).C.find(c => c.label === 'Veiligheid').s]; });
check('optie B: 20% slechte reviews = afgewezen; optie C: gedeelde badkamer afgewezen en veiligheid onvoldoende = onbekend', opt[0] === 'f' && opt[1].join() === 'Eigen badkamer' && opt[2] === 'o', JSON.stringify(opt));
await page.click('[data-a=hotelTerug][data-i="0"]');
check('keuze intrekken: verblijf weer leeg, opties blijven', await page.evaluate(() => { const st = __rr.T().hotels.lijst[0]; return !st.bevestigd && !st.naam && st.opties[0].naam === 'Hotel A'; }));
check('overzicht per dag toont hotelstatus', /nog te bevestigen|geen verblijf/.test(await page.textContent('[data-calc=dagHotels]')));
const brief = await page.evaluate(() => document.querySelector('[data-a=kopie][data-v*="Zoek 3 hotels"]').dataset.v);
check('hotelopdracht bevat plaats, data, maximumprijs, uitzondering en criteria', /Zoek 3 hotels in/.test(brief) && /Maximumprijs 100/.test(brief) && /tot 135/.test(brief) && /Booking minimaal 8/.test(brief) && /Eigen badkamer: ja/.test(brief) && /veiligheid is altijd een eis/.test(brief), brief);

console.log('Auto-intake: soort auto per land, voorwaarden, extra kosten');
await page.click('[data-t=auto]');
for (const [land, verwacht] of [['Japan', /trein en bus overwegen/], ['Verenigde Staten', /huurauto is meestal verstandig/], ['Portugal', /combinatie van openbaar vervoer en huurauto/]]) {
  await page.fill('#f_auto_land', land);
  const ad = await page.textContent('[data-calc=vervoerAdvies]');
  check(`vervoersadvies voor ${land}`, verwacht.test(ad), ad.slice(0, 150));
}
await page.fill('#f_auto_land', '');
check('advies staat vóór de autointake', await page.evaluate(() => { const a = document.querySelector('[data-calc=vervoerAdvies]'), b = document.querySelector('#f_auto_klasse'); return !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING); }));
await page.selectOption('#f_auto_vervoer', 'ov');
check('keuze trein en bus: huurauto-intake vervalt en autokosten tellen niet', await page.evaluate(() => !__rr.T().auto.nodig && !document.querySelector('#f_auto_klasse') && !!document.querySelector('#f_auto_ovKosten') && !__rr.kostenRegels(__rr.T()).some(x => x.key === 'auto-huur')));
await page.fill('#f_auto_ovKosten', '600');
check('kosten trein en bus komen in het totaal', await page.evaluate(() => __rr.kostenRegels(__rr.T()).find(x => x.key === 'auto-ov').b === 600) && /600/.test(await page.textContent('[data-calc=vervoerVergelijk]')));
await page.selectOption('#f_auto_vervoer', 'auto');
check('terug naar huurauto: intake komt terug', await page.evaluate(() => __rr.T().auto.nodig && !!document.querySelector('#f_auto_klasse')));
await page.fill('#f_auto_ovKosten', '');
await page.evaluate(() => { const t = __rr.T(); t.reis.landen = 'Verenigde Staten, Canada'; t.reis.kind = 1; t.reis.kindLeeftijden = '4'; });
await page.click('[data-t=auto]');
const al = await page.textContent('[data-calc=autoLand]');
check('landprofiel Verenigde Staten/Canada met automaat-richtlijn', /Verenigde Staten \/ Canada/.test(al) && /Automaat is de gewoonte/.test(al), al.slice(0, 200));
check('voorstel klasse bij 3 personen en 2 koffers = Intermediate', /Voorstel voor 3 personen en 2 koffers: Intermediate/.test(al), al.slice(0, 160));
check('reist u met kinderen: melding om kinderzitjes te kiezen', /kies hierboven of kinderzitjes nodig zijn/.test(al));
const prof0 = await page.textContent('[data-calc=dcZoek]');
check('zoekprofiel: onbeperkt, vol-vol, automaat, Intermediate, geen grens', /Unlimited mileage/.test(prof0) && /Full to full/.test(prof0) && /Automatic/.test(prof0) && /Intermediate/.test(prof0) && /Cross-border[\s\S]*no/.test(prof0), prof0.slice(0, 200));
await page.selectOption('#f_auto_zitjes', 'ja'); await page.fill('#f_auto_zitjesAantal', '1');
let z = await page.evaluate(() => __rr.kostenRegels(__rr.T()).find(x => x.key === 'auto-zitjes'));
check('kinderzitjes zonder bedrag = onbekend, niet 0', z && z.b === null && /onbekend/.test(z.opm), JSON.stringify(z));
await page.fill('#f_auto_zitjesKosten', '30');
z = await page.evaluate(() => __rr.kostenRegels(__rr.T()).find(x => x.key === 'auto-zitjes'));
check('kinderzitjes 30 telt mee', z.b === 30);
await page.selectOption('#f_auto_grens', 'ja'); await page.fill('#f_auto_grensLanden', 'Canada'); await page.fill('#f_auto_grensToeslag', '45');
const gl = await page.evaluate(() => __rr.kostenRegels(__rr.T()).find(x => x.key === 'auto-grens'));
check('grenstoeslag 45 telt mee', gl && gl.b === 45, JSON.stringify(gl));
const dcg = await page.textContent('[data-calc=dcZoek]');
check('zoekprofiel en checklist noemen grensoverschrijding naar Canada', /Cross-border[\s\S]*yes: Canada/.test(dcg) && /toegestaan naar Canada/.test(dcg));
await page.selectOption('#f_auto_kmType', 'beperkt'); await page.fill('#f_auto_kmLimiet', '300'); await page.selectOption('#f_auto_kmPer', 'totaal');
await page.evaluate(() => { const t = __rr.T(); t.dagen[2].km = 500; t.dagen[3].km = 0; for (const d of t.dagen) if (d !== t.dagen[2]) d.km = 0; });
await page.fill('#f_auto_kmExtra', '0.25');
const kx = await page.evaluate(() => __rr.kostenRegels(__rr.T()).find(x => x.key === 'auto-km'));
check('500 km route bij limiet 300 totaal x 0,25 = 50 extra', kx && Math.abs(kx.b - 50) < 0.001 && /200 km boven/.test(kx.post), JSON.stringify(kx));
check('zoekprofiel toont gelimiteerde kilometers', /Limited: 300 km per rental/.test(await page.textContent('[data-calc=dcZoek]')));
await page.selectOption('#f_auto_kmPer', 'dag'); await page.fill('#f_auto_kmLimiet', '100');
const kd = await page.evaluate(() => { const t = __rr.T(); return [__rr.kostenRegels(t).some(x => x.key === 'auto-km'), t.auto.ophaalDatum, t.auto.inleverDatum]; });
check('100 km per dag over 23 dagen = 2.300 km limiet: geen extra kosten', kd[0] === false, JSON.stringify(kd));
await page.fill('#f_auto_inleverPlaats', 'Santa Fe');
const eg = await page.evaluate(() => __rr.kostenRegels(__rr.T()).find(x => x.key === 'auto-eenrichting'));
check('andere inleverplaats: eenrichtingstoeslag onbekend zolang niet ingevuld', eg && eg.b === null, JSON.stringify(eg));
await page.fill('#f_auto_inleverPlaats', 'DEN');
check('Europa-profiel voor Portugal', await page.evaluate(() => { const t = __rr.T(); t.reis.landen = 'Portugal'; t.auto.land = ''; return true; }) && (await (async () => { await page.click('[data-t=vlucht]'); await page.click('[data-t=auto]'); return /Europa/.test(await page.textContent('[data-calc=autoLand]')) && /Handgeschakeld is in veel landen/.test(await page.textContent('[data-calc=autoLand]')); })()));
await page.evaluate(() => { const t = __rr.T(); t.reis.kind = 0; t.auto.grens = 'nee'; t.auto.zitjes = ''; t.auto.kmType = 'onbeperkt'; });

console.log('Verzekeringskeuze per reiziger');
const kk = await page.evaluate(() => __rr.T().auto.verzekeringKeuze);
check('nieuwe reis: volledige verzekering is de standaard', kk === 'volledig', kk);
const regel = await page.evaluate(() => __rr.kostenRegels(__rr.T()).find(x => x.key === 'auto-huur'));
check('huurregel waarschuwt dat de prijs de volledige verzekering nog niet bevat', /volledige verzekering/.test(regel.opm) && /volledige verzekering gewenst/.test(regel.post), JSON.stringify(regel));
await page.click('[data-t=auto]'); await page.selectOption('#f_auto_verzekeringKeuze', 'basis');
check('keuze basisdekking wordt onthouden voor nieuwe reizen', await page.evaluate(() => localStorage.getItem('rr_auto_verz') === 'basis'));
await page.evaluate(() => { location.hash = 'start'; }); await page.reload();
promptAntwoord = 'Reis voor andere reiziger';
await page.click('[data-a=nieuw]');
check('andere reis start met de basisdekking als standaard', await page.evaluate(() => __rr.T().auto.verzekeringKeuze === 'basis'));


console.log('Meerdere vertrek- en aankomstluchthavens kiezen');
await page.evaluate(() => { __rr.T().vlucht.zoekVan = ''; location.hash = 'vlucht'; }); await page.reload();
const lhVan = async x => { await page.fill('#in_zoekVan', x); await page.click('[data-a=luchthavenToe][data-f=zoekVan]'); await page.waitForTimeout(80); };
await lhVan('Amsterdam'); await lhVan('  bru '); await lhVan('Frankfurt');
let van = await page.evaluate(() => __rr.T().vlucht.zoekVan);
check('luchthavens toevoegen op plaatsnaam en code, hoofdletters en zonder spaties', van === 'AMS, BRU, FRA', van);
await lhVan('ams'); check('dubbele luchthaven wordt niet nog eens toegevoegd', (await page.evaluate(() => __rr.T().vlucht.zoekVan)) === 'AMS, BRU, FRA' && /staat er al bij/.test(await page.textContent('#melding')));
await page.fill('#in_zoekVan', 'DUS'); await page.press('#in_zoekVan', 'Enter'); await page.waitForTimeout(100);
check('Enter voegt de luchthaven toe', (await page.evaluate(() => __rr.T().vlucht.zoekVan)) === 'AMS, BRU, FRA, DUS');
check('elke gekozen luchthaven staat als eigen blokje met naam en een verwijderknop', (await page.locator('[data-a=luchthavenWeg][data-f=zoekVan]').count()) === 4 && /Amsterdam/.test(await page.textContent('#app')));
await page.click('[data-a=luchthavenWeg][data-f=zoekVan][data-c=BRU]');
check('luchthaven verwijderen', (await page.evaluate(() => __rr.T().vlucht.zoekVan)) === 'AMS, FRA, DUS');
await lhVan('ZZZ'); check('onbekende code: toegevoegd met waarschuwing om te controleren', (await page.evaluate(() => __rr.T().vlucht.zoekVan)).endsWith('ZZZ') && /staat niet in de eigen lijst/.test(await page.textContent('#melding')));
await page.fill('#in_zoekNaar', 'Plaats Bestaat Niet'); await page.click('[data-a=luchthavenToe][data-f=zoekNaar]');
check('onbekende plaats: melding, niets toegevoegd', /Geen luchthaven gevonden/.test(await page.textContent('#melding')));
await page.click('[data-a=vasteVertrek]');
check('vaste vertrekpunten worden toegevoegd zonder de rest te wissen', (await page.evaluate(() => __rr.T().vlucht.zoekVan)) === 'AMS, FRA, DUS, ZZZ, BRU');
check('zoekopdracht voor Get-Roam toont alle vertrekluchthavens', /AMS, FRA, DUS, ZZZ, BRU/.test(await page.textContent('[data-calc=roam]')));

console.log('Oude intake.json direct in de app inlezen (zonder Claude)');
const fx = join(mkdtempSync(join(tmpdir(), 'rr-intake-')), 'intake.json');
writeFileSync(fx, JSON.stringify({ reis: { naam: 'Rondreis VS', plaats: 'Dallas', periodeVan: '2027-03-01', periodeTot: '2027-06-01', duurMin: 22, duurMax: 25, personen: 2 }, vlucht: { straal1: 500, maxUren: 15, maxOverstappen: 1, maaltijden: true, openJaw: 'nee' }, reiskosten: { liters: 30, literprijs: 2.5, parkeren: 200 }, auto: { klasse: 'intermediate', km: true, brandstof: true, verzekering: true, automaat: true, afleveren: 'zelfde' }, hotels: { prijsDoel: 100, prijsRuimte: 35, minWaardering: 8, minGoogle: 4, ontbijt: true, badkamer: true, wifi: true, parkeerHotel: true, maxKmPerVerplaatsing: 400, maxRijuren: 6 }, overig: { interesses: 'Historie, musea, casino, strand, muziek, bar (50+)', rustdag: true } }));
await page.evaluate(() => { location.hash = 'start'; }); await page.reload();
await page.setInputFiles('input[type=file][data-ch=importeer]', fx); await page.waitForTimeout(500);
const im = await page.evaluate(() => { const t = __rr.T(); return { n: t.naam, bev: Object.keys(t.bevestigd).length, van: t.vlucht.zoekVan, naar: t.vlucht.zoekNaar, d: [t.vlucht.exactVan, t.vlucht.exactTot, t.vlucht.dagenMin, t.vlucht.dagenMax], km: [t.gids.maxKm, t.gids.maxUren], uitz: t.hotels.crit.maxUitz, ints: t.gids.interesses.join(), noot: (t.importNotities || []).join(' ') }; });
check('app leest de intake zelf in: zoekcriteria, hotelgrenzen en interesses, geen enkele stap bevestigd', im.n === 'Rondreis VS' && im.bev === 0 && im.van === 'FRA, DUS, AMS, BRU' && /DFW/.test(im.naar) && /DAL/.test(im.naar) && im.d.join() === '2027-03-01,2027-06-01,22,25' && im.km.join() === '400,6' && im.uitz === 135 && /stad/.test(im.ints) && /musea/.test(im.ints), JSON.stringify(im));
check('afwijking van de intake wordt gemeld (35% prijsruimte)', /35%/.test(im.noot));
check('na het inlezen staat u in stap 1 en zijn de andere stappen en de reisgids nog dicht', (await page.textContent('#tabs .act')).includes('1 Vlucht') && (await page.locator('#tabs button.slot').count()) === 7);
check('zoekopdracht voor Get-Roam is meteen klaar', /DFW/.test(await page.textContent('[data-calc=roam]')) && /22/.test(await page.textContent('[data-calc=roam]')));
let roamPost = ''; await ctx.route('https://get-roam.com/flexible-search', r => { roamPost = r.request().method() + ' ' + (r.request().postData() || ''); r.fulfill({ body: '<p>Get-Roam</p>', contentType: 'text/html' }); });
const [pop] = await Promise.all([page.waitForEvent('popup'), page.click('[data-calc=roam] [data-a=roamZoek]')]); await pop.waitForLoadState().catch(() => { });
check('één klik stuurt de zoekopdracht ingevuld naar Get-Roam (POST met luchthavens, datums, dagen, volwassenen)', pop.url().startsWith('https://get-roam.com/flexible-search') && /^POST/.test(roamPost) && /fly_from=/.test(roamPost) && /fly_to=/.test(roamPost) && /date_from=/.test(roamPost) && /nights_in_dst_from=22/.test(roamPost) && /adults=2/.test(roamPost), roamPost); await pop.close();
check('knop "kopieer alles" voor Get-Roam is weg', await page.locator('[data-calc=roam] [data-a=kopieOpen], [data-calc=roam] button:has-text("Kopieer alle velden")').count() === 0);
await page.click('[data-t=start]');
check('startpagina toont de volgende stap en leidt er direct naartoe', /Volgende stap/.test(await page.textContent('#app')) && await (async () => { await page.click('.card:has(h2:has-text("Volgende stap")) [data-a=tab]'); return (await page.textContent('#tabs .act')).includes('1 Vlucht'); })());

console.log('Luchthavens binnen een straal (eigen lijst in de app)');
await page.evaluate(() => { location.hash = 'start'; }); await page.reload();
const lu = await page.evaluate(() => { const r = window.__rr.luchthavensBijPlaats('Dallas', 500, 15); return { v: r.voorkeur && r.voorkeur[0], codes: r.lijst.map(x => x.code), n: window.__rr.aantalLuchthavens }; });
check('Dallas: voorkeur DFW en binnen 500 km o.a. DAL, AUS, HOU, IAH, SAT, OKC, TUL, SHV, LIT', lu.v === 'DFW' && ['DFW', 'DAL', 'AUS', 'HOU', 'IAH', 'SAT', 'OKC', 'TUL', 'SHV', 'LIT'].every(c => lu.codes.includes(c)), JSON.stringify(lu));
check('luchthavens ver weg (Denver, New York) staan niet in de straal van Dallas', !lu.codes.includes('DEN') && !lu.codes.includes('JFK'));
promptAntwoord = 'Straaltest'; await page.click('[data-a=nieuw]');
await page.click('details.sub > summary:has-text("Luchthavens in de buurt")'); await page.fill('#f_vlucht_zoekPlaats', 'Dallas'); await page.fill('#f_vlucht_straal', '500');
check('knop voegt de aankomstluchthavens binnen de straal toe', await (async () => { await page.click('[data-a=luchthavensVullen]'); await page.waitForTimeout(200); return (await page.evaluate(() => __rr.T().vlucht.zoekNaar)).startsWith('DFW, DAL'); })());
check('overzicht toont namen en afstanden', /Dallas Love Field/.test(await page.textContent('[data-calc=luchthavensStraal]')));
await page.click('[data-a=vasteVertrek]');
check('vaste vertrekpunten FRA, DUS, AMS, BRU', (await page.evaluate(() => __rr.T().vlucht.zoekVan)) === 'FRA, DUS, AMS, BRU');
await page.fill('#f_vlucht_zoekPlaats', 'Plaats Bestaat Niet');
check('onbekende plaats: duidelijke melding, geen gok', /Geen luchthaven gevonden/.test(await page.textContent('[data-calc=luchthavensStraal]')));
check('oude Skyscanner-onderdelen zijn verdwenen en index.html verwijst door', !existsSync(join(hier, 'lib.mjs')) && !existsSync(join(hier, '..', 'intake.html')) && /reisgids\.html/.test(readFileSync(join(hier, '..', 'index.html'), 'utf8')));
const vreemd = [...hosts].filter(h => h && !/(^|\.)open-meteo\.com$|^api\.frankfurter\.dev$/.test(h));
check('de app maakt alleen verzoeken aan Open-Meteo en Frankfurter (op verzoek); nooit aan Claude of een server van ons', vreemd.length === 0, vreemd.join(','));
console.log('Uitleg met vraagtekentje');
await page.evaluate(() => { const t = __rr.demoReis(); __rr.DB().reizen[t.id] = t; __rr.DB().actief = t.id; __rr.opslaan(); location.hash = 'auto'; location.reload(); }); await page.waitForTimeout(400);
const qm = page.locator('label:has-text("Eigen risico") .qm').first();
check('vraagtekentje staat bij een lastig begrip', await qm.count() === 1);
check('uitleg is eerst verborgen', await qm.getAttribute('aria-expanded') === 'false');
await qm.click();
check('tik op het vraagtekentje toont de uitleg', await qm.getAttribute('aria-expanded') === 'true' && (await page.locator('.uitleg:visible').first().textContent()).includes('altijd zelf betaalt'));
await qm.click();
check('tweede tik verbergt de uitleg weer', await qm.getAttribute('aria-expanded') === 'false');
console.log('Terug-knop');
await page.evaluate(() => { location.hash = 'kosten'; location.reload(); }); await page.waitForTimeout(300);
await page.locator('#tabs button', { hasText: 'Gegevens' }).click(); await page.waitForTimeout(150);
await page.goBack(); await page.waitForTimeout(250);
check('terug-knop brengt het scherm terug naar het vorige tabblad', (await page.textContent('#tabs button.act')).includes('Kosten'));
await page.goForward(); await page.waitForTimeout(250);
check('vooruit-knop werkt ook', (await page.textContent('#tabs button.act')).includes('Gegevens'));
console.log('Doorlichting hoog: dag verwijderen, stappen opnieuw bevestigen, back-up met hotelfoto, vangnet');
await page.evaluate(() => { location.hash = 'start'; }); await page.reload();
await page.click('[data-a=demo]');
const fotoBlob = maakPng(4, 4);
await page.evaluate(async b => { const t = __rr.T(); const u = new Uint8Array(b); await __rr.fotoPut('f-dag', new Blob([u], { type: 'image/png' })); await __rr.fotoPut('f-hotel', new Blob([u], { type: 'image/png' })); t.dagen[0].dagboek.fotos.push({ id: 'f-dag', cap: '' }); t.dagen[0].dagboek.tekst = 'mooie dag'; t.hotels.lijst[0].opties[0].foto = 'f-hotel'; t.hotels.lijst[0].foto = 'f-hotel'; __rr.opslaan(); }, [...fotoBlob]);
await page.evaluate(() => { location.hash = 'route'; }); await page.reload(); await page.waitForTimeout(150);
dialoogTekst = '';
await page.click('[data-a=del][data-p=dagen][data-i="0"]'); await page.waitForTimeout(200);
check('dag verwijderen: vraag noemt de dag en het aantal foto’s', /Dag 1/.test(dialoogTekst) && /1 foto/.test(dialoogTekst) && /dagboek/.test(dialoogTekst), dialoogTekst);
check('verwijderde dag staat in de prullenbak en de foto is nog bewaard', await page.evaluate(async () => __rr.T().dagenPrullenbak.length === 1 && !!(await __rr.fotoGet('f-dag'))));
await page.click('[data-a=dagHerstel][data-i="0"]'); await page.waitForTimeout(150);
check('dag herstellen brengt dag, dagboek en foto terug', await page.evaluate(() => { const t = __rr.T(); return t.dagenPrullenbak.length === 0 && t.dagen[0].dagboek.fotos[0].id === 'f-dag' && t.dagen[0].dagboek.tekst === 'mooie dag'; }));
await page.evaluate(() => { location.hash = 'data'; }); await page.reload();
const [dl2] = await Promise.all([page.waitForEvent('download'), page.click('[data-a=export][data-f="1"]')]);
const uit2 = JSON.parse(readFileSync(await dl2.path(), 'utf8'));
check('back-up met foto’s bevat ook de hotelfoto', !!uit2.fotos['f-hotel'] && !!uit2.fotos['f-dag']);
/* stap 1 wijzigen zet stap 2 en 3 op opnieuw bevestigen */
await page.evaluate(() => { location.hash = 'vlucht'; }); await page.reload(); await page.waitForTimeout(150);
const dagenVoor = await page.evaluate(() => __rr.T().dagen.length);
await page.fill('#f_vlucht_terugDatum', '2027-05-20'); await page.waitForTimeout(150);
const bev = await page.evaluate(() => { const b = __rr.T().bevestigd; return [b.vlucht.ok, b.auto.ok, b.verblijf.ok, b.auto.reden || '']; });
check('wijziging in stap 1 laat stap 2 en 3 opnieuw bevestigen, met uitleg', bev[0] === true && bev[1] === false && bev[2] === false && /Vlucht/.test(bev[3]), JSON.stringify(bev));
check('waarschuwing als de dagen niet meer bij de reisdata passen', await page.evaluate(() => __rr.datumCheck(__rr.T()).some(x => /passen niet bij de reisdata/.test(x))));
check('reisgids is weer vergrendeld tot de stappen opnieuw zijn bevestigd', await page.evaluate(() => { __rr.render(); return !!document.querySelector('#tabs button.slot'); }));
/* render-fout: scherm blijft bruikbaar met knop voor ruwe gegevens */
await page.evaluate(() => { window.__d = __rr.T().vlucht; __rr.T().vlucht = null; __rr.render(); });
check('fout bij tonen geeft melding en knop "Ruwe gegevens downloaden" in plaats van een leeg scherm', (await page.textContent('#app')).includes('Er ging iets mis') && await page.locator('[data-a=ruwDownload]').count() === 1);
const [dl3] = await Promise.all([page.waitForEvent('download'), page.click('[data-a=ruwDownload]')]);
check('ruwe gegevens zijn te downloaden en bevatten de reizen', !!JSON.parse(readFileSync(await dl3.path(), 'utf8')).reizen);
await page.evaluate(() => { __rr.T().vlucht = window.__d; __rr.render(); });
/* kapotte opslag: kopie bewaren en banner tonen (aparte browservenster, eigen opslag) */
{
  const ctx2 = await browser.newContext(); const p2 = await ctx2.newPage();
  await p2.addInitScript(() => { if (!sessionStorage.getItem('x')) { sessionStorage.setItem('x', '1'); localStorage.setItem('rr_reizen_v1', '{kapot'); } });
  await p2.route('https://**', r => r.abort());
  await p2.goto(url); await p2.waitForTimeout(200);
  check('kapotte opslag: melding met knop voor ruwe gegevens', (await p2.textContent('#app')).includes('konden niet worden gelezen') && await p2.locator('[data-a=ruwDownload]').count() === 1);
  check('kapotte opslag: kopie bewaard onder aparte naam', await p2.evaluate(() => localStorage.getItem('rr_reizen_v1_kapot') === '{kapot'));
  await ctx2.close();
}

console.log('Doorlichting middel: kosten (geannuleerd, werkelijk, voorbereiding), tweede venster, back-upherinnering');
await page.evaluate(() => { location.hash = 'start'; }); await page.reload();
await page.click('[data-a=demo]');
const kkM = await page.evaluate(() => {
  const t = __rr.T(), som = () => __rr.kostenSom(__rr.kostenRegels(t)).bekend, voor = som();
  t.vlucht.status = 'geannuleerd'; const zonderVlucht = som(), vlRij = __rr.kostenRegels(t).find(x => x.key === 'vlucht');
  t.vlucht.status = 'idee'; t.hotels.lijst[0].status = 'geannuleerd'; const zonderHotel = som(); t.hotels.lijst[0].status = 'idee';
  t.voorbereiding[3].kosten = 100; const metVoorb = som(), vr = __rr.kostenRegels(t).find(x => x.key === 'voorb-' + t.voorbereiding[3].id); t.voorbereiding[3].kosten = null;
  return { voor, zonderVlucht, zonderHotel, metVoorb, vlB: vlRij.b, vrB: vr && vr.b };
});
check('geannuleerde vlucht telt niet mee', kkM.vlB === 0 && kkM.zonderVlucht < kkM.voor - 400, JSON.stringify(kkM));
check('geannuleerd hotel telt niet mee', kkM.zonderHotel < kkM.voor - 100, JSON.stringify(kkM));
check('kosten bij voorbereidingstaken tellen mee in het totaal', kkM.vrB === 100 && kkM.metVoorb > kkM.voor, JSON.stringify(kkM));
await page.evaluate(() => { const t = __rr.T(), R = __rr.kostenRegels(t), sleutel = R.find(x => x.key === 'vlucht').key; t.werkelijk[sleutel] = 450; t.werkelijk['hotel-verdwenen'] = 999; location.hash = 'kosten'; return 1; });
await page.reload(); await page.waitForTimeout(150);
const kostTekstM = await page.textContent('#app');
check('werkelijk telt alleen bestaande posten; verdwenen post wordt gemeld', kostTekstM.includes('niet meer bestaan') && /999/.test(kostTekstM) && await page.evaluate(() => { const t = __rr.T(); return __rr.kostenRegels(t).length > 0; }));
await page.click('[data-a=weesWis]'); await page.waitForTimeout(100);
check('verdwenen werkelijke bedragen zijn te wissen', await page.evaluate(() => !('hotel-verdwenen' in __rr.T().werkelijk) && __rr.T().werkelijk.vlucht === 450));
await page.evaluate(() => dispatchEvent(new StorageEvent('storage', { key: 'rr_reizen_v1' }))); await page.waitForTimeout(100);
check('wijziging in een ander venster geeft een herlaad-melding', (await page.textContent('#app')).includes('in een ander venster'));
/* back-upherinnering: alleen voor echte reizen met bevestigde stap, niet voor de demo */
await page.evaluate(() => { location.hash = 'start'; }); await page.reload();
check('geen back-upherinnering bij de demo-reis', !(await page.textContent('#app')).includes('nog geen back-up'));
await page.evaluate(() => { const t = __rr.nieuweReis('Echte reis'); t.bevestigd.vlucht = { ok: true, op: new Date().toISOString(), gewijzigd: false }; __rr.DB().reizen[t.id] = t; __rr.DB().actief = t.id; delete __rr.DB().laatsteBackup; __rr.opslaan(); __rr.render(); });
check('back-upherinnering bij een echte reis zonder back-up', (await page.textContent('#app')).includes('nog geen back-up'));
await page.evaluate(() => { __rr.DB().laatsteBackup = new Date().toISOString(); __rr.render(); });
check('herinnering verdwijnt na een recente back-up', !(await page.textContent('#app')).includes('nog geen back-up'));

console.log('Doorlichting 11: literprijs niet verzonnen');
check('nieuwe reis start zonder literprijs; brandstof naar luchthaven blijft onbekend', await page.evaluate(() => { const t = __rr.nieuweReis('x'); t.vlucht.literprijs === null; const R = __rr.kostenRegels(t); return t.vlucht.literprijs === null && R.find(x => x.key === 'vlucht-brandstof').b === null; }));

console.log('Doorlichting 12: vaste voorkeuren vluchten gecontroleerd');
await page.evaluate(() => { location.hash = 'start'; }); await page.reload(); await page.click('[data-a=demo]');
await page.evaluate(() => { const t = __rr.T(), v = t.vlucht; v.vliegUren = 16; v.stops = '1 / 0'; v.directPrijs = null; v.prijs = 1000; v.prijsPer = 'groep'; v.prijsValuta = 'EUR'; location.hash = 'vlucht'; return 1; });
await page.reload(); await page.waitForTimeout(150);
let vtx = await page.textContent('[data-calc=vluchtCheck]');
check('vliegtijd boven het maximum geeft een waarschuwing', /16 uur is meer dan uw maximum van 14/.test(vtx), vtx);
check('overstap zonder rechtstreekse referentieprijs vraagt om die prijs', /prijs van de beste rechtstreekse vlucht/.test(vtx));
await page.evaluate(() => { __rr.T().vlucht.directPrijs = 1100; __rr.render(); });
check('overstap die minder dan € 200 goedkoper is wordt gemeld', /minstens € 200 voordeel/.test(await page.textContent('[data-calc=vluchtCheck]')));
await page.evaluate(() => { __rr.T().vlucht.directPrijs = 1300; __rr.render(); });
check('overstap die € 300 goedkoper is wordt niet gemeld', !/minstens € 200 voordeel/.test(await page.textContent('[data-calc=vluchtCheck]')));

console.log('Doorlichting 13: plaats van een dag wijzigen wist locatie en weer');
await page.evaluate(() => { location.hash = 'start'; }); await page.reload(); await page.click('[data-a=demo]');
await page.evaluate(() => { const d = __rr.T().dagen[2]; d.geo = { lat: 1, lon: 2, naam: 'x' }; d.tz = 'Europe/Lisbon'; d.weer = { type: 'voorspelling' }; location.hash = 'route'; });
await page.reload(); await page.waitForTimeout(150);
await page.fill('[data-b="dagen.2.plaats"]', 'Coimbra'); await page.waitForTimeout(100);
check('andere plaats wist oude coördinaten, tijdzone en weer van die dag', await page.evaluate(() => { const d = __rr.T().dagen[2]; return d.geo === null && d.tz === '' && d.weer === null; }));

console.log('Doorlichting 14: hotelwaarschuwingen met één rekenregel');
await page.evaluate(() => { location.hash = 'start'; }); await page.reload(); await page.click('[data-a=demo]');
{
  const w = await page.evaluate(() => { const t = __rr.T(), h = t.hotels.lijst[0], uit = []; const tekst = () => __rr.waarschuwingen(t).map(x => x[1]).filter(x => /Lissabon/.test(x)).join('|');
    uit.push(tekst()); h.uitzondering = true; uit.push(tekst()); h.uitzondering = false;
    h.annuleerTot = '2026-01-01'; h.status = 'idee'; uit.push(tekst()); const kl = __rr.waarschuwingen(t).find(x => /verlopen/.test(x[1])); uit.push(kl ? kl[0] : 'geen');
    h.status = 'geboekt'; uit.push(tekst()); return uit; });
  check('prijs alles inbegrepen (95 + 15 parkeren) boven € 100 geeft een waarschuwing', /110 per nacht \(alles inbegrepen\)|110.*boven het maximum/.test(w[0]), w[0]);
  check('bevestigde uitzondering haalt de prijswaarschuwing weg', !/alles inbegrepen\) is boven het maximum/.test(w[1]));
  check('verlopen annuleerperiode vóór vertrek is geel (let), niet rood', w[3] === 'let', w[3]);
  check('na definitieve boeking geen melding over verlopen annuleerperiode', !/verlopen/.test(w[4]));
}

console.log('Doorlichting 17: veel foto’s: voorbeeldfoto en back-up in delen');
{
  await page.evaluate(() => { location.hash = 'start'; }); await page.reload(); await page.click('[data-a=demo]');
  await page.evaluate(async b => { const t = __rr.T(), u = new Uint8Array(b); for (let i = 0; i < 45; i++) { await __rr.fotoPut('m' + i, new Blob([u], { type: 'image/png' })); t.dagen[0].dagboek.fotos.push({ id: 'm' + i, cap: '' }); } __rr.opslaan(); location.hash = 'dagboek'; }, [...maakPng(8, 8)]);
  await page.reload(); await page.waitForTimeout(600);
  check('dagboek toont voorbeeldfoto’s (mini) in plaats van de volle foto', await page.evaluate(async () => !!(await __rr.fotoGet('m0:mini'))));
  await page.evaluate(() => { location.hash = 'data'; }); await page.reload();
  const dls = []; page.on('download', d => dls.push(d));
  await page.click('[data-a=export][data-f="1"]'); await page.waitForTimeout(1500);
  check('45 foto’s worden in 2 delen gedownload', dls.length === 2, String(dls.length));
  const d2 = JSON.parse(readFileSync(await dls[1].path(), 'utf8'));
  check('deel 2 bevat alleen foto’s, deel 1 de reisgegevens', !d2.reizen && d2.deel === 2 && JSON.parse(readFileSync(await dls[0].path(), 'utf8')).reizen !== undefined);
  await page.evaluate(() => __rr.fotoPut('m44', new Blob(['x'])).then(() => 1));
  const f2 = join(mkdtempSync(join(tmpdir(), 'rr-')), 'deel2.json'); writeFileSync(f2, JSON.stringify(d2));
  await page.setInputFiles('input[data-ch=importeer]', f2); await page.waitForTimeout(500);
  check('foto’s uit een los deel worden weer ingelezen', await page.evaluate(async () => { const b = await __rr.fotoGet('m44'); return b && b.size > 10; }));
}

console.log('Doorlichting laag 21-26: datum, getallen, uren, scores, herprijs, landrichtlijnen');
{
  const r = await page.evaluate(() => {
    const t = __rr.nieuweReis('x'), o = { prijsB: 120, prijsA: 0, prijsH: '', linkB: 'https://b', linkA: 'https://a', site: '' };
    __rr.herprijs(o);
    const ov = id => __rr.VERVOER.find(v => v.re.test(id)).advies;
    return {
      d: [__rr.okD('2027-02-31'), __rr.okD('2027-02-28'), __rr.okD('2028-02-29')],
      n: [__rr.num(' '), __rr.num('2,45'), __rr.num('x'), __rr.num('12'), __rr.num(true)],
      u: [__rr.urenFmt(1.999), __rr.urenFmt(2.5), __rr.urenFmt(null)],
      h: [o.prijs, o.bron, o.link], neg: __rr.hotelBron(10, 12, 5, 10).s, negMin: __rr.hotelBron(30, -1, 5, 10).s,
      ijs: ov('IJsland'), zam: __rr.landProfielen('Zuid-Amerika')[0].id, vs: __rr.landProfielen('Verenigde Staten')[0].id, uae: __rr.landProfielen('Verenigde Arabische Emiraten')[0].id,
      lin: __rr.landProfielen('Ierland').some(p => p.id === 'links'), vk: __rr.landProfielen('Verenigd Koninkrijk').some(p => p.id === 'links')
    };
  });
  check('31 februari is geen geldige datum, 29 februari 2028 wel', r.d.join() === 'false,true,true', r.d.join());
  check('lege invoer is geen 0 en 2,45 wordt 2.45', r.n[0] === null && r.n[1] === 2.45 && r.n[2] === null && r.n[3] === 12 && r.n[4] === null, JSON.stringify(r.n));
  check('uren: 1,999 uur wordt 2u00 (niet 1u60)', r.u[0] === '2u00' && r.u[1] === '2u30' && r.u[2] === '—', r.u.join());
  check('herprijs: prijs 0 telt niet als goedkoopste en de link hoort bij de gekozen bron', r.h[0] === 120 && r.h[1] === 'Booking.com' && r.h[2] === 'https://b', r.h.join());
  check('meer negatieve reviews dan reviews is ongeldig, geen onterecht oordeel', r.neg === 'niet verifieerbaar' && r.negMin === 'niet verifieerbaar');
  check('IJsland: huurauto als hoofdvervoer', r.ijs === 'auto');
  check('Zuid-Amerika en Verenigde Arabische Emiraten zijn geen VS', r.zam !== 'vs' && r.uae !== 'vs' && r.vs === 'vs', JSON.stringify([r.zam, r.uae, r.vs]));
  check('links rijden bij Ierland en het Verenigd Koninkrijk', r.lin && r.vk);
}

console.log('Doorlichting 19/20: import opschonen en controleren');
{
  await page.evaluate(() => { location.hash = 'data'; }); await page.reload();
  const r = await page.evaluate(() => { const t = __rr.demoReis(); t.vlucht.link = 'javascript:alert(1)'; t.hotels.lijst[0].site = ' JavaScript:alert(2)'; const s = __rr.schoon({ reizen: { x: t } }).reizen.x; let fout = ''; try { __rr.controleerReizen({ ok: t, stuk: { naam: 'kapot' } }); } catch (e) { fout = e.message; } return { l: s.vlucht.link, h: s.hotels.lijst[0].site, fout }; });
  check('javascript:-links worden bij het inlezen weggehaald', r.l === '' && r.h === '', JSON.stringify(r));
  check('half kapot bestand wordt geweigerd met uitleg (niets half ingelezen)', /kapot|beschadigd|onvolledig/.test(r.fout) && /niets ingelezen/.test(r.fout), r.fout);
  const aantal = await page.evaluate(() => Object.keys(__rr.DB().reizen).length);
  const f3 = join(mkdtempSync(join(tmpdir(), 'rr-')), 'stuk.json'); writeFileSync(f3, JSON.stringify({ versie: 1, reizen: { a: { naam: 'kapot' } } }));
  await page.setInputFiles('input[type=file][data-ch=importeer]', f3); await page.waitForTimeout(400);
  check('beschadigde back-up verandert de bestaande reizen niet', await page.evaluate(n => Object.keys(__rr.DB().reizen).length === n, aantal) && /Inlezen mislukt/.test(await page.textContent('#melding')));
}

console.log('Doorlichting 29: kopieerknop meldt mislukken eerlijk');
{
  await page.evaluate(() => { location.hash = 'vlucht'; }); await page.reload();
  await page.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('geweigerd')) }, configurable: true }); document.execCommand = () => false; });
  await page.evaluate(() => __rr.A.kopie({ dataset: { v: 'tekst' } })); await page.waitForTimeout(100);
  check('mislukt kopiëren geeft een foutmelding in plaats van "Gekopieerd"', /niet gelukt/.test(await page.textContent('#melding')));
}

console.log('Punt 18: rumoerig is een eis, uitzondering € 135');
{
  await page.evaluate(() => { location.hash = 'start'; }); await page.reload(); await page.click('[data-a=demo]');
  const g = await page.evaluate(() => { const t = __rr.T(), st = t.hotels.lijst[0], o = st.opties[0], les = () => __rr.hotelToets(t, o, st).C.find(c => c.label === 'Geluid'); const r = [t.hotels.crit.rustig, t.hotels.crit.maxUitz, les().s]; o.rustig = 'rumoerig'; r.push(les().s); o.rustig = 'rustig'; o.rumoerigPct = 30; r.push(les().s); o.rumoerigPct = 10; r.push(les().s); o.rumoerigPct = 2; r.push(les().s); return r; });
  check('nieuwe criteria: niet rumoerig is een eis en de uitzondering is € 135', g[0] === 'ja' && g[1] === 135, g.join());
  check('geluid: rustig ok, rumoerig voldoet niet, 30% afkeuren, 10% let op, 2% ok', g.slice(2).join() === 'ok,f,f,l,ok', g.join());
}

check('geen scriptfouten in de console', consoleFouten.length === 0, consoleFouten.join(' | '));
await browser.close();
console.log(`\n${ok} geslaagd, ${fouten} mislukt`);
process.exit(fouten ? 1 : 0);
