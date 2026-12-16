'use strict';
const ac=require('acorn'),{check,hash,utf}=require('./asar.cjs'),{editJs}=require('./transform.cjs');
const known113='f45e62c48b3afc2eb93e310632c61938f415862e465505bd92f65554676a3d2c';
const known109='acb410ef8ff68df5d739b7624bace6dd555bdbc93348a8ce8d27a6405a9ace56';
function once(s,re,patch,name){let count=0;const out=s.replace(re,(...args)=>{count++;return patch(...args)});check(count===1,`${name}：应有 1 处，实际 ${count} 处`);return out}
function options(raw,defaults){const d=JSON.parse(defaults),o=raw?JSON.parse(raw.replace(/^\uFEFF/,'')):{};
  check(o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).every(k=>Object.hasOwn(d,k)&&typeof o[k]==='boolean'),'options.json 必须使用已知的布尔选项');return {...d,...o}}
function plan(bundle,asset,opt){
  const {entries,text,get,pkg,sha}=bundle;
  const changes=new Map(),report=[],warnings=[],counts={},roles={},scripts=new Map();let callCount=0;
  const incoming={};const pageKeys=[];
  for(const [f,v] of entries){
    if(!/^webapp\/.*\.(?:js|htm|html)$/i.test(f))continue;
    const s=utf(v.bytes);
    if(/\.js$/i.test(f)){
      scripts.set(f,s);callCount+=(s.match(/\.writeXlog(?:List|CDN|ErrorCDN)?\s*\(/g)||[]).length;
      const has=(...w)=>w.every(x=>s.includes(x));
      const tests={logger:has('writeXlogList','writeXlogErrorCDN','errorlog.kookapp.com.cn/e.gif','experience.kookapp.com.cn/e.gif'),
        roster:sha===known113&&has('this.resetGuildMuteInfo(','getGuildInfoRequest','newActions.guildUser.addGuild'),
        main:has('set_sentry_userinfo','getServerSentryUrl','window.loggerSdk','installLogging'),
        batch:has('webLogUploadUrl','openLogLoop','processLocalStorageLogs'),sentry:has('getServerSentryUrl','GlobalHandlers','dsn:')&&!has('set_sentry_userinfo'),
        boot:has('isRelaunchProactiveUpdate','[CheckUpdate] 开始检查更新','getUpdateVersion'),
        background:has('[startSilentUpdate]','[checkUpdate] start','[startModuleUpdate]'),
        detect:has('detect called before bindIO','fetchLatest','empty hot-module response')};
      for(const [k,ok] of Object.entries(tests))if(ok){(roles[k]??=[]).push(f);(incoming[f]??=new Set()).add(k)}
    }else if(/<head\b/i.test(s))pageKeys.push(f);
  }
  for(const name of ['boot','background','main',...(opt.diagnostics?['sentry','batch']:[])])check(roles[name]?.length===1,`模块 ${name} 未能唯一定位，候选 ${roles[name]?.length||0}`);
  check(roles.detect?.includes(roles.main[0]),'Web 更新入口变化');
  if(opt.diagnostics)check(roles.logger?.includes(roles.main[0]),'日志入口已变化');
  if(sha===known113)check(roles.roster?.length===1,'语音列表模块定位异常');
  else warnings.push('当前版本未验证语音成员补查，保留原逻辑。');
  const fields={};
  function set(k,body,role){
    check(entries.has(k)&&!changes.has(k),'重复修改或缺失文件 '+k);
    if(k.endsWith('.js'))ac.parse(body,{ecmaVersion:'latest',allowHashBang:true});
    if(text(k)!==body)changes.set(k,body);
    report.push({file:k,role,before:hash(get(k)),after:hash(body)});
  }
  for(const [k,rs] of Object.entries(incoming)){
    const orig=scripts.get(k),s=editJs(orig,k,opt,rs,counts);
    if(rs.has('logger')&&opt.diagnostics)check(!/errorlog\.kookapp\.com\.cn\/e\.gif|experience\.kookapp\.com\.cn\/e\.gif/.test(s),'日志残留 '+k);
    if(rs.has('main')){
      if(opt.diagnostics)check(!s.includes('set_sentry_userinfo')&&!s.includes('init loggerSdk failed'),'初始化残留');
      if(opt.hardwareSurvey&&s.includes('/api/v3/security/report'))check(counts.survey===1,'出现独立报告地址，但未定位到已知可选任务');
    }
    if(rs.has('batch')&&opt.diagnostics)check(!s.includes('webLogUploadUrl'),'批量组件残留');
    set(k,s,[...rs].join('+'));
  }
  for(const k of ['update.start','update.response','update.poll','update.download','update.module','hot.init','hot.interval','hot.flush','hot.apply'])check(counts[k]===1,'更新控制未通过检查：'+k);
  if(!counts.survey&&opt.hardwareSurvey)warnings.push('未见已知独立画像任务，本次不应用该项。');
  if(!counts['booster.init']&&opt.partners)warnings.push('未见已知的启动加速器设置分支。');
  if(roles.logger?.length!==2)warnings.push('日志实现份数发生变化，请核对。');
  const native=asset('local-modules.js'),policy=asset('policy.js'),cfg=JSON.stringify(opt);
  const script=`;(()=>{'use strict';\n${asset('update-controls.js')}\ninstallUpdateControls(${JSON.stringify(pkg.version)},${sha===known113});})();\n;(()=>{'use strict';\n${policy}\n${asset('renderer.js')}\nstartPage(${cfg},decide,localData);})();\n`;
  ac.parse(script,{ecmaVersion:'latest'});check(!/<\/script/i.test(script),'页面注入标记冲突');
  const home=pageKeys.filter(f=>/\/index\.html?$/.test(f)&&text(f).includes('kook-ads-container')&&text(f).includes('kook-settings-container'));
  const bar=pageKeys.filter(f=>/\/toolbar\.html?$/.test(f)&&text(f).includes('toolbar'));
  check(home.length===1&&bar.length<=1,'页面入口缺失或歧义');
  if(!bar.length)warnings.push('未找到独立工具栏页面');
  for(const k of [...home,...bar]){
    let s=text(k);check(!/data-kl-version|data-kook-lite|http-equiv=["']Content-Security-Policy/i.test(s),'检测到既有补丁或不兼容页面策略 '+k);
    if(opt.diagnostics)s=s.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi,tag=>{
      if(!tag.includes('hm.baidu.com/hm.js'))return tag;
      check(tag.length<1300&&(/\bsrc\s*=\s*["']https?:\/\/hm\.baidu\.com/i.test(tag)||tag.includes('_hmt')),'百度统计与其他脚本合并，需复核');
      return '<script>var _hmt={push:function(){return 0}}</script>';
    });
    s=once(s,/<head\b[^>]*>(?:\s*<meta\s+charset=["']?utf-8["']?\s*\/?>)?/gi,t=>t+'<script data-kl-version="4">'+script+'</script>',k);
    set(k,s,'page');
  }
  if(opt.ads)for(const k of pageKeys.filter(k=>/\/exp\/(qh|index)\.html?$/.test(k))){
    const s=text(k);check(/exp[-_]root/.test(s)&&/exp_(qh|index)[.]/.test(s),'实验页业务变化 '+k);
    set(k,'<!doctype html><html><head><meta charset="utf-8"><title>KOOK</title></head><body></body></html>','ad-page');
  }
  const main=pkg.main.replace(/^\.\//,'');check(/^src\/[\w.-]+\.js$/.test(main)&&text(main).includes('@qwerchuan/little-byte')&&/require\(['"]\.\/main['"]\)/.test(text(main)),'未确认 Electron 主入口');
  set(main,`;(()=>{'use strict';\n${policy}\n${asset('main.js')}\nstartMain(${cfg},decide);})();\n`+text(main),'bootstrap');
  const request='src/utils/request.js';check(text(request).includes('net.request')&&text(request).includes('nodeFetch'),'主进程请求模块变化');
  set(request,once(text(request),/function\s+netFetch\s*\(\s*url\s*,\s*options\s*\)\s*\{/g,h=>h+`\n${policy}\nconst kl=decide(url,options?.method,'https://www.kookapp.cn/',${cfg});
  if(kl){if(kl==='partner'||kl==='partner-unavailable')return Promise.reject(new Error('Partner disabled locally'));
  const data={code:0,message:'',data:localData(kl)};return Promise.resolve({status:200,ok:true,json:async()=>data,text:async()=>JSON.stringify(data)});}\n`,'netFetch'),'node-request');
  const loader='node_modules/@qwerchuan/little-byte/lib/loader/index.js';
  const modules={...(opt.diagnostics?{'log/base':['writeXlogCDN','writeLog'],'log/BuriedPoint':['writeLog','/api/v3/qos/experience'],'log/reportLog':['reportErrorLog','errorlog.kookapp.com.cn']}:{}),
    ...(opt.partners?{'browser_native/native/booster':['isRunning','xunyou.node'],'browser_native/native/ggplay':['isGameRuning','isSupportArchive','getGameParams'],'browser_native/native/GGPlayWin':['GGPlayWin','ggplay-get-status']}:{} )};
  for(const [name,markers] of Object.entries(modules)){
    const file='src/'+name+'.bytecode';check(markers.every(k=>get(file).includes(k)),'字节码接口特征改变：'+name);fields[name]=hash(get(file));
  }
  if(Object.keys(modules).length){
    check(text(loader).includes("require(\"path\")")&&text(loader).includes("_extensions['.bytecode']"),'字节码加载器类型变化');
    let s=once(text(loader),/const\s+wrapperFn\s*=\s*execByteCode\(filename\);/g,line=>`${native}
    const klName=path.relative(path.resolve(__dirname,'../../../../../src'),filename).split(path.sep).join('/').replace(/\\.bytecode$/,'');
    const klModule=liteModules(klName,${cfg});if(klModule!==undefined){module.exports=klModule;return;}
    ${line}`,'bytecode');
    if(opt.diagnostics)s=once(s,/wrapperFn\.bind\(module\.exports\)\(module\.exports,\s*require,\s*module,\s*filename,\s*path\.dirname\(filename\)\);/g,line=>line+`
    if(klName==='log/base'&&module.exports.Logger?.prototype){const p=module.exports.Logger.prototype;p.writeXlog=()=>undefined;p.writeXlogCDN=async()=>undefined;}`,'log/base');
    set(loader,s,'loader');
  }
  if(opt.diagnostics){
    const s='node_modules/@sentry/electron/main/',entry=s+'index.js',offline=s+'transports/electron-offline-net.js';
    check(text(offline).includes('PersistedRequestQueue')&&text(offline).includes('exports.makeElectronOfflineTransport'),'Sentry 传输器结构改变');
    set(entry,once(text(entry),/exports\.init\s*=\s*\w+\.init;/g,()=>`exports.init=function disabledDiagnostics(){};`,'Sentry init'),'sentry.main');
    set(offline,`'use strict';\nexports.makeElectronOfflineTransport=()=>({send:async()=>({}),flush:async()=>true});\n`,'sentry.discard');
  }
  if(opt.partners){
    for(const key of ['booster','ggplay']){
      const f='src/browser_native/preload/'+key+'.js';check(text(f).includes(key==='booster'?'BOOSTER_TEST_SPEED':'GGPLAY_IS_GAME_RUNNING'),'合作桥接结构变化：'+f);
      set(f,`'use strict';\n${native}\nmodule.exports=liteModules('preload/${key}',{partners:true});\n`,'bridge.'+key);
    }
    const f='src/controllers/taskList/taskList-client.js';let s=text(f);
    for(const key of ['startCheckBooster','stopCheckBooster'])s=once(s,new RegExp('function\\s+'+key+'\\s*\\(\\s*\\)\\s*\\{[^{}]*\\{[^{}]*checkBooster[^{}]*\\}[^{}]*\\}','g'),()=>`function ${key}(){}`,key);
    set(f,s,'partner.poll');
  }
  const candidates=new Set();
  for(const [f,s] of scripts)for(const match of s.matchAll(/(?:\/api)?\/v\d{1,2}\/[a-z0-9_-]+(?:\/[a-z0-9_-]+)*/ig)){
    const p=match[0].replace(/^\/v/,'/api/v');if(/(?:\/ad[-/]|\/promotion\/|report|track|qos|monitor|analytics|log\b|xubei|utm|telemetry|beacon)/i.test(p)&&!policy.includes(p)&&!['/api/v3/security/report','/api/v3/message/report','/api/v2/reports','/api/v2/assets/log','/api/v2/qos/stream-kit','/api/v3/mall/box-log'].includes(p))candidates.add(p);
  }
  const known=[known113,known109].includes(sha);
  if(!known)warnings.push('未在此原包上做过运行验证。检查差异后再决定是否应用。');
  if(!known&&opt.partners)check(counts['booster.init']===1||!scripts.get(roles.main[0]).includes('kook_booster_settings'),'合作初始化仍在但未识别，需复核');
  if(sha!==known113)warnings.push('Web 热更新默认关闭，使用本版本内置的远程入口映射，不套用 0.113.0 的固定映射。');
  return {changes,summary:{version:pkg.version,sha,known,callCount,roles,counts,report,fields,warnings,candidates:[...candidates].sort()}};
}
module.exports={options,plan};
