// Attrezzi comuni alle prove: app già avviata, niente rete esterna, YouTube finto, controllo degli errori in console.
import { test as t, expect } from '@playwright/test';
import type { Page } from '@playwright/test';

/** Player di YouTube finto: avanza con l'orologio, come l'API vera. */
const YT_FINTO = `window.YT={Player:function(el,o){let s=Date.now(),b=(o.playerVars.start||0),on=false,v=1;const f=document.createElement('div');f.id='yt-finto';f.dataset.video=o.videoId;el.replaceWith(f);
const now=()=>on?b+(Date.now()-s)/1000*v:b;Object.assign(this,{playVideo(){if(!on){s=Date.now();on=true}o.events.onStateChange({data:1})},pauseVideo(){b=now();on=false;o.events.onStateChange({data:2})},
seekTo(x){b=x;s=Date.now()},getCurrentTime:now,getDuration:()=>90,setPlaybackRate(x){b=now();s=Date.now();v=x},setVolume(){},destroy(){on=false},getPlayerState:()=>on?1:2});setTimeout(()=>o.events.onReady({target:this}),20)}};window.onYouTubeIframeAPIReady&&window.onYouTubeIframeAPIReady();`;

export const test = t.extend<{ primoAvvio: boolean; errori: string[] }>({
  primoAvvio: [false, { option: true }],
  errori: [
    async ({ page, context, primoAvvio }, usa) => {
      const errori: string[] = [];
      page.on('pageerror', (e) => errori.push(e.message));
      page.on(
        'console',
        (m) =>
          m.type() === 'error' && !/Failed to load|ERR_/.test(m.text()) && errori.push(m.text()),
      );
      await context.route(
        (u) => u.hostname !== 'localhost',
        (r) =>
          r.request().url().includes('youtube.com/iframe_api')
            ? r.fulfill({ contentType: 'text/javascript', body: YT_FINTO })
            : r.abort(),
      );
      if (!primoAvvio)
        await context.addInitScript(() => {
          if (!localStorage.getItem('ih2.impostazioni'))
            localStorage.setItem(
              'ih2.impostazioni',
              JSON.stringify({
                tutorial: 'fatto',
                visti: ['sala', 'lettore', 'scopri', 'letture', 'raccolte'],
              }),
            );
        });
      await usa(errori);
      expect(errori, 'errori in console').toEqual([]);
    },
    { auto: true },
  ],
});
export { expect };

/** Legge o scrive il deposito del ponte dal di fuori, come farebbe Hanzi Studio. */
export const leggiPonte = (page: Page, tabella: string) =>
  page.evaluate(
    (tabella) =>
      new Promise<Record<string, unknown>[]>((ok, ko) => {
        const r = indexedDB.open('hanzi-ponte');
        r.onerror = () => ko(r.error);
        r.onsuccess = () => {
          const q = r.result.transaction(tabella).objectStore(tabella).getAll();
          q.onsuccess = () => (r.result.close(), ok(q.result));
        };
      }),
    tabella,
  );
export const scriviPonte = (page: Page, tabella: string, righe: unknown[]) =>
  page.evaluate(
    ({ tabella, righe }) =>
      new Promise<void>((ok, ko) => {
        const r = indexedDB.open('hanzi-ponte');
        r.onerror = () => ko(r.error);
        r.onsuccess = () => {
          const tx = r.result.transaction(tabella, 'readwrite');
          for (const x of righe) tx.objectStore(tabella).put(x);
          tx.oncomplete = () => {
            r.result.close();
            const c = new BroadcastChannel('hanzi-ponte');
            c.postMessage(1);
            c.close();
            ok();
          };
        };
      }),
    { tabella, righe },
  );
