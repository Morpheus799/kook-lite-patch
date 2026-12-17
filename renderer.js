// Filter only the voice panel's own Rspack queue, before its runtime consumes chunks.
function disableVoiceSurvey(host, count) {
  const queue=host.rspackChunkvoice_panel_v5 ||= [];
  if(!Array.isArray(queue))return;
  function filter(chunk){
    const modules=chunk?.[1];
    if(!modules || typeof modules!=='object')return;
    for(const [id,factory] of Object.entries(modules)){
      if(typeof factory!=='function')continue;
      const code=Function.prototype.toString.call(factory);
      if(!code.includes('/api/v2/qos/voice'))continue;
      const listener=code.includes('voice.room.left') && code.includes('modal/voice_panel/QosSurvey');
      const view=code.includes('voice-qos-survey-mask') && code.includes('voice_qualitytitle');
      if(!listener&&!view)continue;
      // Require a single named export for the listener or a single default component.
      const key=code.match(/\.d\(\w+,\{(\w+):\(\)=>\w+\}\)/)?.[1];
      if(!key || (listener ? key==='default' : key!=='default') || (code.match(/\.d\(/g)||[]).length!==1)continue;
      modules[id]=function(module,exports,require){
        const stub=listener ? ()=>()=>{} : ()=>null;
        if(view)require.r(exports);
        require.d(exports,{[key]:()=>stub});
      };
      count(listener?'survey-listener-disabled':'survey-view-disabled');
    }
  }
  queue.forEach(filter);
  // Rspack saves the previous push and replaces it. Capture each delegate separately.
  const wrap=next=>function(...chunks){
    for(const chunk of chunks)filter(chunk);
    return Reflect.apply(next,this,chunks);
  };
  let push=wrap(queue.push);
  Object.defineProperty(queue,'push',{configurable:true,get:()=>push,set(next){push=wrap(next)}});
}

function startPage(opt, decide, localData) {
  if (window.__KOOK_LITE_3__) return;
  const counts = Object.create(null);
  const count = key => { counts[key] = (counts[key] || 0) + 1; };
  if(opt.disableVoiceSurvey)try{disableVoiceSurvey(window,count)}catch{count('survey-init-error')}
  Object.defineProperty(window,'__KOOK_LITE_3__',{value:Object.freeze({version:'4.0.2',
    options:Object.freeze({...opt}), totals:()=>({...counts}), count})});
  const originalFetch = window.fetch;
  if (typeof originalFetch === 'function') {
    window.fetch = function(input, init) {
      let action = '';
      try {
        const url = typeof input === 'string' ? input : input?.url ?? input?.href;
        if (typeof url === 'string') action = decide(url, init?.method ?? input?.method, location.href, opt);
      } catch {}
      if (!action) return originalFetch.apply(this, arguments);
      const signal = init?.signal ?? input?.signal;
      if (signal?.aborted) return Promise.reject(signal.reason ?? new DOMException('Aborted','AbortError'));
      if (action==='partner-unavailable' || action==='partner') {
        count(action);
        return Promise.resolve(new Response(JSON.stringify({code:403,message:'该合作服务已在本机停用'}),{status:403,headers:{'Content-Type':'application/json'}}));
      }
      const data = localData(action);
      const response = data === null && action!=='voice-survey' && action!=='promo-card' ? new Response(null,{status:204}) :
        new Response(JSON.stringify({code:0,message:'',data}),{status:200,headers:{'Content-Type':'application/json'}});
      count(action);
      return Promise.resolve(response);
    };
  }
  if (opt.diagnostics) {
    const queue=[];
    queue.push=()=>{count('aplus'); return 0;};
    window.aplus_queue=queue;
    if (!document.getElementById('beacon-aplus')) {
      const marker=document.createElement('meta');
      marker.id='beacon-aplus';
      marker.name='kook-lite-no-analytics';
      document.head.appendChild(marker);
    }
  }
  if (opt.ads) {
    try {
      const qh = {loadAd(){count('ad-sdk');}, closeAd(){}, destroy(){}};
      Object.defineProperty(window,'QH_SSP_AD',{configurable:true,get:()=>qh,set(){}});
    } catch {}
  }
  const style = document.createElement('style');
  style.dataset.kookLite='3';
  style.textContent = (opt.disableVoiceSurvey ? '.voice-qos-survey-mask,.voice-qos-survey{display:none!important}' : '') + (opt.partners ? `
    .bar-kook-booster,.kook-booster-bar,.accelerator-promotion,.team-marketing,.team-marketing-tooltip,
    .app-tool-item:has(.accelerator-logo),.app-tool-item:has(.xunyou),.app-tool-item:has(.booster-icon),
    #discover-page .partnership-area,#discover-page .partner-area,.discover-page .partnership-area,
    .discover-page .partner-area,.discover-page .special-project-button,.discover-page .kd-task-link-anchor,
    .discover-page .kd-task-button,.discover-page .discover-livelink-special-task-list,
    .discover-page .mio-task-view-container,.audio-box-container .prolmotion-task-list,
    a[href*="/direct/kookbooster"],a[href*="/direct/gamingPartner"],
    [data-kl-partner="hide"],.user-setting-mf-toolbox-floating-menu [title*="加速器"] {display:none!important;}
  ` : '') + (opt.ads ? `
    #kook-ads-container,#qihoo360-ad-container,.discover-goods-ad,.discover-goods-ad-img,
    .ad-placement,.kook-ad-image,.mixed-ad-carousel-wrapper,.mixed-ad-carousel,.static-ad-placeholder,
    .channel-list-ad-loading,.sdk-ad-container,[id^="sdk-ad-container-"],.radio-room-ad-banner,
    .discover-corner-ad-patch,.kd-coarse-ad-card,.team-marketing,.team-marketing-tooltip,
    .gdt-ad-clickable-element,.mall-banner-module,.user-setting-mf-invitation-banner,
    .shop-icon-tooltip-big,.shop-icon-tooltip-small,
    .audio-center-promotion,[class*="audio-center-promotion-"],.audio-box-container .promotion-info,
    .audio-box-container .promotion-entry,.audio-box-container .promotion-banner,
    .audio-box-container .promotion-task-state,.audio-box-container .promotion-filter-content,
    .audio-box-container .promotion-reward,.promotion-banner-section,.accelerator-promotion,
    .chose-install-dialog .chose-install-head,.chose-install-dialog .chose-install-body>.promotion,
    iframe[src*="/app/exp/qh.htm"],#discover-page .discover-module .banner-list-container,
    #kook-modals-container>div:has(.modal-body.promotion-dialog):not(:has(.modal-body:not(.promotion-dialog))),
    .modal-wrapper:has(.modal-body.promotion-dialog),.modal-body.promotion-dialog,
    [data-kl-promo="1"] { display:none!important; }
  ` : '') + (opt.simplifyDiscovery ? `
    #discover-page .discover-menu .entry-line[data-kl-menu="hide"],
    #discover-page .discover-module-group:has(.discover-post-legacy),
    #discover-page .discover-page-layout-content .banner-list-container,
    #discover-page .discover-page-layout-content .game-tab-module {display:none!important;}
  ` : '');
  (document.head || document.documentElement).appendChild(style);
  function begin() {
    const targets='.panel-tool-item,.user-setting-mf-toolbox [title],.user-setting-mf-toolbox [aria-label],.discover-page .footer-button-area button,.app-tool-name,.app-tool-item .tool-auth-desc,.user-setting-mf-toolbox-floating-menu [title],.discover-menu .entry-line,.user-setting-mf-toolbox-floating-menu [aria-label],.shop-icon-tooltip-small-content,.shop-icon-tooltip-big-content,.control-center-toolbar [title],.control-center-toolbar [aria-label],.app-tool-item [title]';
    const area='.panel-tool-item,.user-setting-mf-toolbox,.discover-menu,.audio-box-container,#discover-page,.app-tool-item,.user-setting-mf-toolbox-floating-menu,.control-center-toolbar,.shop-icon-tooltip-small-content,.shop-icon-tooltip-big-content';
    function partner(el) {
      const label=[el.title,el.getAttribute('aria-label'),el.textContent].filter(Boolean).join(' ').replace(/\s+/g,'');
      const row=el.closest('.app-tool-item,.panel-tool-item,.entry-line,button,[role="menuitem"],.tool-item')||el;
      if (/迅游|KOOK加速器|游戏加速器|租号|租玩|GGPlay|租贝|虚贝|游戏服务中心|顺网云电脑|^加速器$|^陪玩$|^商单合作$|Steam畅玩/i.test(label)) row.dataset.klPartner='hide';
      else if(el.matches('.app-tool-name,.entry-line,.panel-tool-item') && row.dataset.klPartner) delete row.dataset.klPartner;
    }
    const entry = '#discover-page .discover-menu .entry-line';
    const audio = '.audio-box-container';
    function inspect(el) {
      if (opt.simplifyDiscovery && el.matches(entry)) {
        const label=(el.textContent||'').replace(/\s/g,'');
        if (label && !/^(开黑|服务器|搜索服务器|查找服务器|发现服务器)$/.test(label)) el.dataset.klMenu='hide';
        else delete el.dataset.klMenu;
      }
      if (opt.ads && el.matches(audio)) {
        for (const node of el.querySelectorAll('.promotion-title,.promotion-subtitle,.promotion-task-state,[data-kl-promo]')) {
          const card=node.closest('.audio-center-promotion,.promotion-info,.promotion-entry') || node;
          if (card.matches('.audio-center-promotion,.promotion-info,.promotion-entry,.promotion-title,.promotion-subtitle,.promotion-task-state')) card.dataset.klPromo='1';
          else delete card.dataset.klPromo;
        }
      }
    }
    let pending=false;
    function refresh() {
      pending=false;
      document.querySelectorAll(entry+','+audio).forEach(inspect);
      if(opt.partners) document.querySelectorAll(targets).forEach(partner);
    }
    refresh();
    if (opt.ads || opt.simplifyDiscovery || opt.partners) new MutationObserver(records=>{
      if(pending) return;
      const scope = area;
      for(const r of records) {
        const owner = r.target.nodeType===1?r.target:r.target.parentElement;
        if(owner?.closest(scope) || Array.from(r.addedNodes).some(n=>n.nodeType===1 && (n.matches(scope)||n.querySelector(scope)))) {
          pending=true;setTimeout(refresh,120);break;
        }
      }
    }).observe(document.body,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['aria-label','title']});
    if (!opt.openFirstServerOnLaunch || window.top!==window) return;
    const end = performance.now()+10000;
    const ctrl=new AbortController();
    const cancel=()=>ctrl.abort();
    for(const type of ['pointerdown','keydown','wheel']) window.addEventListener(type,cancel,{once:true,capture:true,signal:ctrl.signal});
    function hop() {
      if(ctrl.signal.aborted) return;
      if(performance.now()>end || /^\/app\/(channels|login|friends|settings)(\/|$)/.test(location.pathname)) return cancel();
      if(location.pathname==='/app/discover' && !document.querySelector('[role=dialog],.modal-body')) {
        const item=document.querySelector('div.sort-guild-item-new div.icon-button');
        if(item && item.getClientRects().length) {
          cancel();
          for (const type of ['mousedown','mouseup','click']) item.dispatchEvent(new MouseEvent(type,{bubbles:true,cancelable:true}));
          count('launch-hop');return;
        }
      }
      setTimeout(hop,400);
    }
    setTimeout(hop,900);
  }
  if (document.readyState==='loading') document.addEventListener('DOMContentLoaded',begin,{once:true}); else begin();
  console.info('[KOOK Lite 4] renderer ready');
}
