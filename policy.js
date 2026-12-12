// Returned values are local decisions, not records of remote acceptance.
function decide(input, method, base, opt) {
  let u;
  try { u = new URL(input, base); } catch { return ''; }
  const h = u.hostname.toLowerCase().replace(/\.$/, '');
  const under = name => h === name || h.endsWith('.' + name);
  if (!['https:','http:','ws:','wss:'].includes(u.protocol)) return '';
  if (opt.diagnostics && ['log-report.volcvideos.com','log-report.rtc.volcvideo.com','apmplus.volces.com'].includes(h)) return 'rtc-web-diagnostics';
  if (opt.partners && (under('xunyou.com') || under('xubei.com') || under('steamboxs.com') || under('xubei-test.com'))) return 'partner';
  if (u.protocol === 'ws:' || u.protocol === 'wss:') return '';
  const p = u.pathname.replace(/\/+$/, '') || '/';
  const verb = (method || 'GET').toUpperCase();
  if (opt.ads && (under('mediav.com') || ['cpro.baidustatic.com','eclick.baidu.com','dspadx.57dh.com'].includes(h) ||
    (h === 'qzs.gdtimg.com' && p.startsWith('/union/res/pc/')))) return 'ad-sdk';
  if (opt.diagnostics) {
    if (h === 'hm.baidu.com') return 'baidu';
    if (h === 'quicktracking-api.kookapp.cn' || (h === 'o.alicdn.com' && p.startsWith('/QTSDK/quicktracking-sdk/'))) return 'quicktracking';
    if (h === 'sentry.kookapp.cn') return 'sentry';
    if ((h === 'experience.kookapp.com.cn' || h === 'errorlog.kookapp.com.cn') && p === '/e.gif') return 'cdn';
  }
  if (!['localhost','127.0.0.1','[::1]'].includes(h) && !['kookapp.cn','kookyuyin.cn','kaiheila.cn','kookapp.com.cn'].some(under)) return '';
  const path = /^\/v[23]\//.test(p) ? '/api' + p : p;
  if (opt.partners) {
    if (path === '/api/v3/mall/index' && u.searchParams.get('elements') === 'xubeiService') return 'partner-info';
    if (path === '/api/v3/game/gg-launch-play') return 'partner-unavailable';
    if (path === '/api/v3/product/xubei-products') return 'rental-products';
    if (['/api/v3/product/xubei-info','/api/v3/user/booster-vip-query'].includes(path)) return 'partner-info';
    if (path === '/api/v2/game/extra-status-switch' && verb === 'POST') return 'presence';
  }
  if (opt.diagnostics && path === '/api/v3/qos/experience' && verb === 'POST') return 'qos';
  // The voice survey auto-submits a default rating on unmount. Suppress the
  // invitation, but leave explicit submissions and all media control untouched.
  if (opt.diagnostics && path === '/api/v2/qos/voice' && verb === 'GET') return 'voice-survey';
  if (opt.ads && verb === 'GET') {
    if (path === '/api/v3/ad/list') return 'goods';
    if (path === '/api/v3/ad-placement/list') return 'placement';
    if (['/api/v3/promotion/ongoing','/api/v3/promotion/console-center','/api/v3/promotion/task-list',
      '/api/v3/promotion/card-task-list'].includes(path)) return 'promotion';
    if (path === '/api/v3/promotion/card-task') return 'promo-card';
  }
  if (opt.ads && verb === 'POST' && ['/api/v3/game/utm-plan-changed','/api/v3/user/utm',
    '/api/v3/ad-placement/track-view','/api/v3/ad-placement/close',
    '/api/v3/promotion/first-record-popup-view','/api/v3/promotion/process-start',
    '/api/v3/promotion/process-end'].includes(path)) return 'promo-events';
  if (opt.gameAndMusicPresence && verb === 'POST' && path === '/api/v3/game/report') return 'process-events';
  if (opt.gameAndMusicPresence && ((verb === 'PATCH' && /^\/api\/v2\/games\/activity\/\d+$/.test(path)) ||
    (verb === 'POST' && ['/api/v2/games/music-activity','/api/v2/game/extra-status-switch'].includes(path)))) return 'presence';
  if (opt.idlePresence && verb === 'POST' && path === '/api/v3/user/report-activity') return 'idle';
  return '';
}

function localData(kind) {
  if (kind === 'partner-info') return {};
  if (kind === 'rental-products') return {products:[]};
  if (kind === 'process-events') return {};
  if (kind === 'goods') return {items:[],meta:{page:1,page_total:0,total:0}};
  if (kind === 'placement' || kind === 'promotion') return [];
  return null;
}
