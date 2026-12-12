// Runs in bootstrap. No persistent identifiers, full URLs or query strings in logs.
function startMain(opt, decide) {
  const {app, session} = require('electron');
  const seen = new WeakSet();
  function install(ses) {
    if (!ses || seen.has(ses)) return;
    try {
      ses.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*','ws://*/*','wss://*/*']}, (info, done) => {
        let kind = '';
        try { kind = decide(info.url, info.method, undefined, opt); } catch {}
        if (kind) console.info('[KOOK Lite 4] cancelled:',kind);
        done({cancel: !!kind});
      });
      seen.add(ses);
    } catch (e) { console.warn('[KOOK Lite 4] session filter unavailable', e.name); }
  }
  // Do not take ownership of unrelated partitions or the mini-game request handler.
  function ready() { install(session.defaultSession); console.info('[KOOK Lite 4] main ready'); }
  if (app.isReady()) ready(); else app.whenReady().then(ready).catch(() => console.warn('[KOOK Lite 4] not ready'));
}
