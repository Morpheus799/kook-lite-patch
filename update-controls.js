// Use the matching host's built-in map where no reviewed release snapshot exists.
function installUpdateControls(buildVersion,knownRelease) {
  if (window.__KLUpdates) return;
  const prefix = 'kook-lite.updates.';
  const state = {version:false,web:false};
  const listeners = new Set();
  const panels = new Set();
  const store = () => window.Kaiheila?.setting;
  function read(key) {
    try {
      const raw=store()?.get?.(prefix+key, '');
      if (typeof raw==='string' && raw) return raw;
    } catch {}
    try { return localStorage.getItem(prefix+key) || ''; } catch { return ''; }
  }
  function save(key,value) {
    let saved=false;
    try {
      const bridge=store();
      if (typeof bridge?.set==='function' && typeof bridge.get==='function') {
        bridge.set(prefix+key,value);
        saved=bridge.get(prefix+key,'')===value;
      }
    } catch {}
    try { localStorage.setItem(prefix+key,value); } catch {}
    return saved || read(key)===value;
  }
  for(const name of Object.keys(state)) state[name]=read(name)==='1';
  const savedMapKey='webMap.'+buildVersion;
  // The mounted client's cached official release names. Always construct the origin
  // locally. Never deserialize a URL, JS, credential, or HTML from preferences.
  const shipped=knownRelease?{
    base:'base_v4_prod_12070715_949a4', discover:'discover_v674_prod_12041346_e84ba',
    guild:'guild_v18_prod_12080328_b46f9', settings:'settings_v16_prod_12031112_f87fe',
    gift:'gift_v5_prod_12031111_f87fe', voice_runtime:'voice_runtime_v8_prod_12080328_b46f9',
    voice_panel:'voice_panel_v5_prod_12070853_8ad10', tutorial:'tutorial_v2_prod_12031113_f87fe',
    order_tracker:'order_tracker_v001_prod_12031112_f87fe', mall:'mall_v274_prod_12031112_f87fe',
    profile:'profile_v4_prod_12031112_f87fe', thread:'thread_v3_prod_12031112_f87fe'
  }:{};
  const keys=['base','discover','guild','settings','gift','voice_runtime','voice_panel','tutorial','order_tracker','mall','profile','thread','help_center'];
  const valid=(k,v)=>typeof v==='string' && v.startsWith(k+'_v') && /^[a-z_]+_v\d{1,8}_prod_\d{8}_[a-f0-9]{4,32}$/.test(v);
  const entry=(k,v)=>`https://img.kookapp.cn/${k}_new/${v}/remoteEntry.js`;
  function pinned(fallback){
    let memo={};
    try {memo=JSON.parse(read(savedMapKey))||{}} catch {}
    const map={...fallback};
    for(const k of keys){
      const name=valid(k,memo[k])?memo[k]:shipped[k];
      if(name && (knownRelease||Object.hasOwn(map,k))) map[k]={name,entry:entry(k,name)};
    }
    return map;
  }
  let currentNames=null;
  function remember(modules) {
    if(!state.web || !Array.isArray(modules)) return;
    const names={};
    for(const m of modules){
      if(!m || !keys.includes(m.key) || typeof m.entry!=='string')continue;
      const name=m.name||m.entry.split('/').at(-2);
      if(valid(m.key,name) && m.entry===entry(m.key,name))names[m.key]=name;
    }
    if(['base','settings','guild','voice_runtime','voice_panel'].every(k=>names[k]))currentNames=names;
  }
  function refresh(){
    for(const el of panels){
      if(!el.isConnected){panels.delete(el);continue;}
      for(const btn of el.querySelectorAll('[data-kl-toggle]')){
        const on=state[btn.dataset.klToggle];
        btn.setAttribute('aria-checked',String(on));
        btn.title=on?'已开启，点击关闭':'已关闭，点击开启';
      }
    }
  }
  function notify(key){
    refresh();
    for(const callback of listeners){try{callback(key,state[key])}catch{}}
  }
  function toggle(key,el){
    if(!Object.hasOwn(state,key)) return;
    const enabled=!state[key];
    const note=el.querySelector('[data-kl-note]');
    if(key==='web'&&!enabled&&currentNames)save(savedMapKey,JSON.stringify(currentNames));
    if(!save(key,enabled?'1':'0')){note.textContent='保存失败，请重试';return;}
    state[key]=enabled;
    notify(key);
    note.textContent=enabled?'已开启':'已关闭';
    clearTimeout(el._klNotice);
    el._klNotice=setTimeout(()=>{note.textContent=''},2300);
  }
  window.addEventListener('storage',event=>{
    for(const key of Object.keys(state))if(event.key===prefix+key){state[key]=read(key)==='1';notify(key)}
  });
  Object.defineProperty(window,'__KLUpdates',{value:Object.freeze({
    get version(){return state.version},get web(){return state.web},pinned,remember,
    listen(fn){listeners.add(fn);return ()=>listeners.delete(fn)}
  })});
  const css=document.createElement('style');
  css.textContent=`
    .kl-updates{color:var(--color-text-primary,inherit);background:var(--color-bg-setting-base,rgba(128,128,128,.09));border-radius:16px;flex:none;margin:0 0 20px;box-sizing:border-box;min-width:0;text-align:left}
    .kl-updates .klu-header{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:16px 24px 0;font-size:13px;font-weight:600;line-height:18px;color:var(--color-text-secondary,inherit)}
    .kl-updates [data-kl-note]{font-weight:400;font-size:12px}
    .kl-updates .klu-row{display:flex;align-items:center;justify-content:space-between;gap:20px;padding:16px 24px;cursor:pointer}
    .kl-updates .klu-row+.klu-row{border-top:1px solid var(--color-neutral-border-subtle,rgba(128,128,128,.18))}
    .kl-updates .klu-label{font-size:14px;line-height:20px;font-weight:500}
    .kl-updates .klu-hint{color:var(--color-text-tertiary,inherit);font-size:13px;line-height:19px;margin-top:4px;white-space:normal}
    .kl-updates button[role=switch]{display:block;position:relative;box-sizing:border-box;flex:0 0 36px;width:36px;min-width:36px;height:20px;padding:0!important;margin:0;cursor:pointer;border-radius:12px;border:0;appearance:none;background:var(--color-neutral-bg-strong,#858b96);transition:background .15s}
    .kl-updates button[role=switch]::after{content:'';position:absolute;width:16px;height:16px;border-radius:50%;background:white;box-shadow:0 1px 3px #0003;left:2px;top:2px;transition:transform .15s}
    .kl-updates button[aria-checked=true]{background:var(--color-brand-primary,#4c73ee)}
    .kl-updates button[aria-checked=true]::after{transform:translateX(16px)}
    .kl-updates button:focus-visible{outline:2px solid var(--color-brand-primary,#4c73ee);outline-offset:3px}
    .user-setting-mf-changelog:has(.kl-updates) .user-setting-mf-changelog-content-wrapper{min-height:72px;flex:1 1 auto}
    @media(prefers-reduced-motion:reduce){.kl-updates button,.kl-updates button::after{transition:none!important}}
  `;
  (document.head||document.documentElement).appendChild(css);
  const anchors='.user-setting-mf-changelog-content-wrapper,.user-setting-mf-windows-setting-form';
  function mount(){
    for(const old of panels)if(!old.isConnected)panels.delete(old);
    for(const anchor of document.querySelectorAll(anchors)){
      const parent=anchor.parentElement;
      if(!parent||parent.querySelector(':scope > .kl-updates'))continue;
      const el=document.createElement('section');
      el.className='kl-updates';el.setAttribute('aria-label','KOOK Lite 更新设置');
      el.innerHTML='<div class="klu-header"><span>更新设置 · KOOK Lite</span><span data-kl-note role="status"></span></div>';
      for(const [key,title,hint] of [
        ['version','自动版本更新','自动检查并下载客户端和原生模块更新。关闭后仍可手动检查。'],
        ['web','Web 热更新','自动获取和替换界面模块。关闭后沿用固定版本。']
      ]){
        const row=document.createElement('div');row.className='klu-row';
        row.innerHTML='<div><div class="klu-label"></div><div class="klu-hint"></div></div><button type="button" role="switch"></button>';
        row.querySelector('.klu-label').textContent=title;row.querySelector('.klu-hint').textContent=hint;
        const button=row.querySelector('button');button.dataset.klToggle=key;button.setAttribute('aria-label',title);
        row.addEventListener('click',e=>{e.stopPropagation();toggle(key,el)});
        el.appendChild(row);
      }
      parent.insertBefore(el,anchor);panels.add(el);
    }
    refresh();
  }
  function ready(){
    mount();
    new MutationObserver(records=>{
      for(const r of records){
        for(const n of r.addedNodes)if(n.nodeType===1&&(n.matches(anchors)||n.querySelector(anchors)))return mount();
        for(const n of r.removedNodes)if(n.nodeType===1&&n.matches('.kl-updates'))return mount();
      }
    }).observe(document.body,{childList:true,subtree:true});
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',ready,{once:true});else ready();
}
