// Prova l'APK di debug su un Android acceso (emulatore o telefono con adb): icone, dati comuni, «Condividi», ritorno, voce, file.
// Uso: node prova.mjs <app-debug.apk> [cartella delle foto]
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { setTimeout as pausa } from 'node:timers/promises';

const [apk, foto = 'foto-apk'] = process.argv.slice(2);
const APP = 'app.hanzi.insieme';
mkdirSync(foto, { recursive: true });
const adb = (...a) => execFileSync('adb', a, { encoding: 'utf8', maxBuffer: 1e8 });
const sh = (c) => adb('shell', c);
const scatta = (n) =>
  writeFileSync(
    `${foto}/${n}.png`,
    execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 1e8 }),
  );

let ws;
let numero = 0;
const attese = new Map();
async function collega() {
  const pid = sh(`pidof ${APP}`).trim();
  adb('forward', 'tcp:9333', `localabstract:webview_devtools_remote_${pid}`);
  const pagina = (await (await fetch('http://localhost:9333/json')).json()).find(
    (x) => x.type === 'page',
  );
  ws?.close();
  ws = new WebSocket(pagina.webSocketDebuggerUrl);
  await new Promise((ok, ko) => {
    ws.onopen = ok;
    ws.onerror = ko;
  });
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    attese.get(d.id)?.(d);
    attese.delete(d.id);
  };
}
async function js(espressione) {
  const id = ++numero;
  const r = await Promise.race([
    new Promise((ok) => {
      attese.set(id, ok);
      ws.send(
        JSON.stringify({
          id,
          method: 'Runtime.evaluate',
          params: {
            expression: espressione,
            awaitPromise: true,
            returnByValue: true,
            userGesture: true,
          },
        }),
      );
    }),
    pausa(10_000).then(() => {
      throw new Error('la pagina non risponde');
    }),
  ]);
  if (r.result?.exceptionDetails)
    throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 400));
  return r.result?.result?.value;
}
/** Ripete finché la condizione è vera; si ricollega se la pagina è cambiata. */
async function finche(cosa, prova, secondi = 60) {
  const fine = Date.now() + secondi * 1000;
  let ultimo;
  while (Date.now() < fine) {
    try {
      ultimo = await prova();
      if (ultimo) return console.log(`✓ ${cosa}`);
    } catch (e) {
      ultimo = e.message;
    }
    await pausa(1500);
  }
  scatta('errore');
  throw new Error(`✗ ${cosa} (ultimo: ${ultimo})`);
}
const nellaPagina = (e) => async () => {
  await collega();
  return js(e);
};
const davanti = () => sh('dumpsys activity activities | grep -E "ResumedActivity"');
const icona = (n) =>
  sh(`am start -n ${APP}/.${n} -a android.intent.action.MAIN -c android.intent.category.LAUNCHER`);
const TESTO = `document.body.innerText.trim().length > 20`;

adb('install', '-r', apk);
sh('logcat -c');

icona('Studio');
await finche(
  'l’icona Studio apre Hanzi Studio',
  nellaPagina(`location.pathname.startsWith('/hanzi-studio/') && ${TESTO}`),
  120,
);
await finche(
  'un solo caricamento: nessuna pagina vuota prima',
  nellaPagina(`performance.getEntriesByType('navigation').length === 1 && history.length <= 2`),
);
console.log(sh('dumpsys webviewupdate | grep -i "current webview package"').trim());
await finche(
  'l’intestazione di Studio sta sotto l’ora',
  nellaPagina(`(() => {
  const d = document.createElement('div');
  d.style.cssText = 'position:fixed;top:0;height:env(safe-area-inset-top,0px)';
  document.body.append(d);
  const ora = d.offsetHeight;
  d.remove();
  const alti = [...document.querySelectorAll('.shell__header a, .shell__header button')].map((e) => e.getBoundingClientRect().top);
  return alti.length > 2 && Math.min(...alti) >= ora && 'spazio per l’ora: ' + ora + 'px';
})()`),
);
console.log(await js(`getComputedStyle(document.querySelector('.shell__header')).paddingTop`));
scatta('1-studio');
await finche(
  'niente service worker, voce presente',
  nellaPagina(`!('serviceWorker' in navigator) && 'speechSynthesis' in window`),
);

// Avvio a freddo ripetuto: la prima pagina non deve dipendere dalla velocità del telefono.
for (const n of ['Interactive', 'Studio', 'Interactive', 'Studio']) {
  sh(`am force-stop ${APP}`);
  icona(n);
  const base = n === 'Studio' ? '/hanzi-studio/' : '/interactive-hanzi/';
  await finche(
    `avvio a freddo di ${n}`,
    nellaPagina(`location.pathname === '${base}' && ${TESTO}`),
  );
}

icona('Studio');
await finche(
  'Studio riapre con i suoi dati',
  nellaPagina(`location.pathname.startsWith('/hanzi-studio/') && ${TESTO}`),
  90,
);
await js(`localStorage.setItem('prova-apk', 'da Studio')`);

icona('Interactive');
await finche(
  'l’icona Interactive apre Interactive Hanzi',
  nellaPagina(`location.pathname.startsWith('/interactive-hanzi/') && ${TESTO}`),
);
await finche(
  'le due app condividono i dati',
  nellaPagina(`localStorage.getItem('prova-apk') === 'da Studio'`),
);
scatta('2-interactive');
await js(`localStorage.removeItem('prova-apk')`);

sh(
  `am start -n ${APP}/.Interactive -a android.intent.action.SEND -t text/plain --es android.intent.extra.TEXT '今天天气很好。'`,
);
await finche(
  '«Condividi» porta il testo in Interactive',
  nellaPagina(
    `location.pathname === '/interactive-hanzi/aggiungi' && new URLSearchParams(location.search).get('testo') === '今天天气很好。' && ${TESTO}`,
  ),
);
scatta('3-condividi');

await js(`location.href = '/hanzi-studio/archivio'`).catch(() => {});
await finche(
  'una pagina interna si apre direttamente',
  nellaPagina(`location.pathname === '/hanzi-studio/archivio' && ${TESTO}`),
);

sh(`am start -a android.intent.action.VIEW -d 'hanzi://accesso#error=prova'`);
await pausa(3000);
await finche('il ritorno dall’accesso riporta all’app', async () => davanti().includes(APP));

await collega();
await js(
  `(() => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['{}'])); a.download = 'prova.json'; a.click(); })()`,
);
await finche('una copia scaricata apre «Condividi» di Android', async () =>
  /Chooser|Resolver|intentresolver/i.test(davanti()),
);
scatta('4-salva');
sh('input keyevent KEYCODE_BACK');
await finche('si torna all’app', async () => davanti().includes(APP));

for (let i = 0; i < 15 && davanti().includes(APP); i++) {
  sh('input keyevent KEYCODE_BACK');
  await pausa(1200);
}
await finche('con «indietro» si esce dall’app', async () => !davanti().includes(APP), 5);

const guasti = sh('logcat -d -b crash')
  .split('\n')
  .filter((r) => r.includes(APP));
if (guasti.length) throw new Error(`Guasti nel registro:\n${guasti.join('\n')}`);
console.log('✓ nessun guasto nel registro');
ws.close();
process.exit(0);
