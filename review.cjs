// KOOK Lite compatibility review. Reads local files only; never loads target code.
'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const hash=x=>crypto.createHash('sha256').update(x).digest('hex');
const decode=b=>new TextDecoder('utf8',{fatal:true}).decode(b);
const sorted=x=>[...new Set(x)].sort();
const diff=(a,b)=>a.filter(v=>!b.includes(v));
const esc=s=>String(s).replace(/[\r\n|`<>]/g,'_');
const join=a=>a.length?a.map(x=>'`'+esc(x)+'`').join('、'):'无';
const known='f45e62c48b3afc2eb93e310632c61938f415862e465505bd92f65554676a3d2c';
const rules=[
 ['主进程入口','src/bootstrap.js',s=>s.includes("require('./main')")&&s.includes('@qwerchuan/little-byte')],
 ['公共请求层','src/utils/request.js',s=>s.includes('function netFetch(url, options) {')&&s.includes('net.request(')],
 ['字节码加载器','node_modules/@qwerchuan/little-byte/lib/loader/index.js',s=>s.includes('const wrapperFn = execByteCode(filename);')&&s.includes('wrapperFn.bind(module.exports)')],
 ['Sentry 初始化','node_modules/@sentry/electron/main/index.js',s=>s.includes('exports.init = sdk.init;')],
 ['Sentry 离线队列','node_modules/@sentry/electron/main/transports/electron-offline-net.js',s=>s.includes('makeElectronOfflineTransport')&&s.includes('PersistedRequestQueue')],
 ['迅游桥接','src/browser_native/preload/booster.js',s=>s.includes('BOOSTER_INSTALL')&&s.includes('BOOSTER_TEST_SPEED')],
 ['GGPlay 桥接','src/browser_native/preload/ggplay.js',s=>s.includes('GGPLAY_START')&&s.includes('GGPLAY_IS_GAME_RUNNING')],
 ['加速器轮询','src/controllers/taskList/taskList-client.js',s=>s.includes('function startCheckBooster()')&&s.includes('function stopCheckBooster()')],
 ['主页面','webapp/build/index.htm',s=>/<head[ >]/i.test(s)&&s.includes('script')],
 ['工具栏','webapp/build/toolbar.htm',s=>/<head[ >]/i.test(s)&&s.includes('script')],
 ['360 广告页','webapp/build/exp/qh.htm',s=>s.includes('exp_qh')],
 ['实验页','webapp/build/exp/index.htm',s=>s.includes('exp_index')],
 ['主日志实现',null,s=>isLog(s)&&s.includes('/api/v3/qos/experience')],
 ['第二份日志实现',null,s=>isLog(s)&&!s.includes('/api/v3/qos/experience')],
 ['Sentry 渲染初始化块',null,s=>s.includes('getServerSentryUrl')&&s.includes('dsn:')&&s.includes('GlobalHandlers')],
 ['批量 SDK',null,s=>s.includes('webLogUploadUrl')&&s.includes('openLogLoop')&&s.includes('writeLog')]
];
function isLog(s){return ['writeXlog','writeXlogList','writeXlogCDN','writeXlogErrorCDN','experience.kookapp.com.cn/e.gif','errorlog.kookapp.com.cn/e.gif'].every(k=>s.includes(k))}
const bc=['log/base','log/BuriedPoint','log/reportLog','SentryReport','browser_native/native/booster','browser_native/native/ggplay','browser_native/native/GGPlayWin'];
function locate(input){
  let p=path.resolve(input);if(fs.statSync(p).isFile())return p;
  const dirs=fs.readdirSync(p,{withFileTypes:true}).filter(e=>e.isDirectory()&&/^app-\d+\.\d+\.\d+$/.test(e.name)).map(e=>e.name).sort((a,b)=>b.localeCompare(a,'en',{numeric:true}));
  if(dirs.length)p=path.join(p,dirs[0]);
  if(fs.existsSync(path.join(p,'resources')))p=path.join(p,'resources');
  for(const k of ['app.asar','app.asar.kooklite-orig'])if(fs.existsSync(path.join(p,k)))return path.join(p,k);
  throw Error('找不到原始 ASAR。请传入安装根目录、版本目录或原始 ASAR 文件。');
}
function signals(){return {paths:new Set(),hosts:new Set(),flags:new Set()}}
function collect(d,s){
  for(const m of s.matchAll(/(?:\/api)?\/v\d{1,2}\/[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*/g)){
    const p=m[0].replace(/^\/v/,'/api/v');
    if(/(?:\/(?:ad|ads|qos|promotion|log|logs|telemetry|stat|stats|track|marketing|analytics|beacon|collect|report|advert|metrics|activity)(?:[\/-]|$)|xubei|gg-launch|booster|exposure|utm|music-activity|report-activity|crash|monitor|diagnostic|\/security\/exchange)/i.test(p)&&!/[0-9]{6,}/.test(p))d.paths.add(p);
  }
  for(const m of s.matchAll(/(?:(?:https?|wss?):)?\/\/(?:[a-z0-9_-]+@)?([a-z0-9-]+(?:\.[a-z0-9-]+)+)/ig)){
    const h=m[1].toLowerCase();if(/tracking|statistic|report|apmplus|sentry|log[.-]|errorlog|analytics|crash|monitor|xunyou|xubei|steamboxs|mediav|gdtimg|57dh|baidu|alicdn|experience\.|beacon|telemetry|metric|umeng|bugly|collect|advert|(^|\.)ads?\./.test(h))d.hosts.add(h);
  }
  for(const k of ['writeXlog','writeXlogCDN','writeXlogErrorCDN','webLogUploadUrl','set_sentry_userinfo','installBoosterConfig','portrait.hardware.cache.v1','[portrait-report]','quicktracking-sdk','aplus_queue','sendBeacon','QH_SSP_AD','ggplay-get-status','XunyouObject','uploadClientLogs','getDeviceFeatureHeader','rtc.enable_auto_log_upload','tracking.xubei.com','顺网科技','game/gg-launch-play'])if(s.includes(k))d.flags.add(k);
}
function finish(s){return Object.fromEntries(Object.entries(s).map(([k,v])=>[k,sorted(v)]))}
function native(res){
  const dirs=[path.join(res,'..','modules'),path.join(res,'app.asar.unpacked')];const entries=new Map();let skipped=0;
  for(const root of dirs){if(!fs.existsSync(root)||fs.lstatSync(root).isSymbolicLink()){skipped++;continue}
    function walk(dir,depth){if(depth>26){skipped++;return}for(const child of fs.readdirSync(dir,{withFileTypes:true})){
      if(child.isSymbolicLink())continue;const f=path.join(dir,child.name);if(child.isDirectory()){walk(f,depth+1);continue}
      if(!child.isFile()||!(/\.(?:dll|node|exe)$/i.test(child.name)))continue;
      if(fs.statSync(f).size>200*1024*1024){skipped++;continue}
      const name=child.name.toLowerCase();if(!entries.has(name))entries.set(name,[]);entries.get(name).push(hash(fs.readFileSync(f)));
    }}walk(root,0);
  }
  return {skipped,files:Object.fromEntries([...entries].sort(([a],[b])=>a.localeCompare(b)).map(([k,a])=>[k,sorted(a).join(',')]))};
}
function scan(input,originalRes){
  const file=locate(input),res=originalRes||path.dirname(file),stat=fs.statSync(file);if(stat.size>512*1024*1024)throw Error('ASAR 超过 512 MiB；需人工检查。');
  const b=fs.readFileSync(file),start=8+b.readUInt32LE(4),hl=b.readUInt32LE(12);
  if(start>b.length||hl>32*1024*1024||hl+16>start||b.readUInt32LE(0)!==4)throw Error('ASAR 头无效');
  const tree=JSON.parse(decode(b.subarray(16,16+hl))),members=new Map();let unavailable=0;let volume=0;
  function walk(t,prefix,depth){if(depth>45)throw Error('目录过深');for(const [n,v] of Object.entries(t.files||{})){
    const key=prefix+n;if(v.files){walk(v,key+'/',depth+1);continue}
    if(v.link||v.unpacked){if(/^(src|webapp)\//.test(key))unavailable++;continue}
    const pos=start+Number(v.offset||0);if(!Number.isSafeInteger(pos)||pos<start||!Number.isSafeInteger(v.size)||v.size<0||pos+v.size>b.length||members.has(key))throw Error('无效成员');
    volume+=v.size;if(volume>2*b.length)throw Error('声明成员总量异常');members.set(key,b.subarray(pos,pos+v.size));
  }}walk(tree,'',0);
  const get=f=>members.has(f)?decode(members.get(f)):'';
  const version=f=>JSON.parse(get(f)||'{}').version||'未知';const pkg=JSON.parse(get('package.json'));
  const s=signals(),web=new Map(),codes=[],nativeMarkers={};let refs=0;
  for(const [k,v] of members){
    if(k.startsWith('src/')&&k.endsWith('.bytecode')){codes.push(k.slice(4,-9));const body=v.toString('latin1');collect(s,body);
      if(/writeXlog|reportErrorLog|qos\/experience|\.kookapp\.com\.cn\/e\.gif|GGPLAY_|BOOSTER_|sentry\.kookapp\.cn|uploadLog|[Tt]elemetry/.test(body))nativeMarkers[k.slice(4,-9)]=true;
    }
    if(!/^(webapp\/|src\/)/.test(k)||!/(\.js|\.html?|\.css)$/.test(k))continue;
    let src;try{src=decode(v)}catch{unavailable++;continue}collect(s,src);
    if(/^webapp\/.*\.js$/.test(k)){web.set(k,src);refs+=(src.match(/\.writeXlog(?:List|CDN|ErrorCDN)?\(/g)||[]).length}
  }
  const slots=rules.map(([role,f,predicate])=>{
    const hits=f?(members.has(f)?[f]:[]):[...web].filter(([k,s])=>predicate(s)).map(([k])=>k);
    const ok=hits.length===1&&predicate(get(hits[0]));return {role,names:hits,ok,sha:ok?hash(members.get(hits[0])):null};
  });
  const jsAt=i=>slots[i].ok?get(slots[i].names[0]):'';const main=jsAt(12),h=jsAt(8),vendor=jsAt(15);
  const snippets={
    '主页百度脚本':h.includes('hm.baidu.com/hm.js')?(/<script>var _hmt=[^<]+<\/script>/.test(h)?'内联创建':/<script[^>]+src=["\x27]https?:\/\/hm\.baidu\.com/.test(h)?'外部 src':'其他'):'未见',
    '两处 Logger 起止': [12,13].every(i=>jsAt(i).includes('writeXlog(){let e=arguments.length')&&jsAt(i).includes('}disable(){window.localStorage.setItem')),
    '页面日志 SDK 注册':main.includes('window.loggerSdk||Promise.all([Promise.resolve().then(n.t.bind(n,69230,23))')&&main.includes('t.logger.warn("[installLogging] init loggerSdk failed",e)}),'),
    '页面 Sentry 绑定':main.includes('(e5||(e5=Promise.all([n.e(3209),n.e(1399)])')&&main.includes('e5=null}))).catch(()=>{}),'),
    '迅游初始化':main.includes('function(e){if(E)return;if(E=!0,!(()=>{try{let{isElectron:e}=n(42812);')&&main.includes('"[installBoosterConfig] setConfig failed",t)}}).catch(()=>{})}(eX),'),
    '游戏和音乐直接调用':main.includes('p=e=>{l.patch("/api/v2/games/activity/".concat(e))}')&&main.includes(',l.post("/api/v2/games/music-activity",t)'),
    '独立画像路径':main.includes('portrait.hardware.cache.v1')&&main.includes('/api/v3/security/report'),
    '批量 SDK 发送器':vendor.includes('t.default=function(){function e(){l()(this,e),this.request=null,this.timer=null,this.webLogUploadUrl=""}')&&vendor.includes('this.request.post(this.webLogUploadUrl,JSON.stringify(t)).then(function(e){}).catch(function(e){})}}]),e}()')
  };
  const core=bc.map(k=>{const code=members.get('src/'+k+'.bytecode'),src=members.get('src/'+k+'.bytesource');return {key:k,code:code?hash(code):null,shape:src?hash(src):null}});
  const adjacent=path.basename(res).toLowerCase()==='resources'?native(res):{files:{},skipped:2};
  const snap={format:1,version:pkg.version,entry:pkg.main,sha:hash(b),sentry:version('node_modules/@sentry/electron/package.json'),little:version('node_modules/@qwerchuan/little-byte/package.json'),web:web.size,refs,slots,snippets,core,codes:sorted(codes),candidates:sorted(Object.keys(nativeMarkers)),signals:finish(s),native:adjacent,unavailable};
  if(fs.statSync(file).mtimeMs!==stat.mtimeMs)throw Error('扫描期间安装包发生变化，请等待更新完成');
  return snap;
}
function report(a,b){
  if(a.format!==1||a.slots.length!==rules.length)throw Error('基线结构不匹配');
  const kind=(x,y)=>!y.ok?(y.names.length>1?'多处候选':'缺失或特征改变'):!x.ok?'新匹配':x.sha===y.sha?'内容相同':x.names[0]===y.names[0]?'同路径，内容变':'已重新定位';
  const same=b.slots.filter((y,i)=>kind(a.slots[i],y)==='内容相同').length, moved=b.slots.filter((y,i)=>kind(a.slots[i],y)==='已重新定位').length;
  const hit=b.slots.filter(t=>t.ok).length;
  const incomplete=a.native.skipped||b.native.skipped;
  const n=incomplete?{}:a.native.files,m=incomplete?{}:b.native.files,changed=Object.keys(m).filter(k=>Object.hasOwn(n,k)&&n[k]!==m[k]);
  const lines=[`# KOOK 升级差异：${esc(a.version)} → ${esc(b.version)}`,'',`只读扫描。${b.sha===known?'目标 ASAR 与 Lite 3.0 的已审核基线相同。':'目标不属于 Lite 3.0 的已审核原包，请勿直接执行旧安装器。'} 这份检查不写安装目录，也不判断运行时实际外发。`,'',
    `- 历史 3.0 的 16 个位置中 ${hit} 个通过基础特征检查；${same} 个内容相同，${moved} 个已按内容重新定位。4.0 实际修改位置请看上方方案。`,
    `- Web 脚本 ${a.web} → ${b.web}；Xlog 家族调用文本 ${a.refs} → ${b.refs}；字节码文件 ${a.codes.length} → ${b.codes.length}。这些计数不代表请求数。`,
    `- 启动文件 ${join([a.entry])} → ${join([b.entry])}；Sentry ${esc(a.sentry)} → ${esc(b.sentry)}；little-byte ${esc(a.little)} → ${esc(b.little)}。`,
    `- 目标原包 SHA-256：${join([b.sha])}。`,'','## 优先看这些差异',''];
  for(const [k,t] of Object.entries({paths:'相关接口字面量',hosts:'相关主机名',flags:'模块标记'}))for(const [label,x,y] of [['新增',b,a],['消失',a,b]])lines.push(`- ${label}${t}：${join(diff(x.signals[k],y.signals[k]))}`);
  lines.push(`- 新进入日志或合作标记集合的字节码：${join(diff(b.candidates,a.candidates))}`,'','## 对照 16 个原始修改位置','','| 功能 | 原包 | 目标包 | 结果 |','|---|---|---|---|');
  const fmt=x=>join(x.names.map(f=>f.replace('webapp/build/static/js/','')));
  b.slots.forEach((y,i)=>lines.push(`| ${y.role} | ${fmt(a.slots[i])} | ${fmt(y)} | ${kind(a.slots[i],y)} |`));
  lines.push('','## 3.0 的易变代码特征','','命中只表示已知文本仍在，未执行替换或证明逻辑等价。未见可能代表功能变更、迁移或没有该功能。','','| 检查项 | 原包 | 目标包 |','|---|---|---|');
  const display=v=>v===true?'命中':v===false?'未见':v;for(const [key,v] of Object.entries(b.snippets))lines.push(`| ${key} | ${display(a.snippets[key])} | ${display(v)} |`);
  lines.push('','## 七个相关字节码模块','','占位文件内容一致不保证实现相同。版本不同时应复测导出、返回值、IPC 和正常对照。','','| 模块 | 字节码 | .bytesource 占位文件 |','|---|---|---|');
  const cmp=(x,y)=>!x||!y?'一方或双方缺失':x===y?'相同':'变化';
  for(let i=0;i<b.core.length;i++)lines.push(`| ${b.core[i].key} | ${cmp(a.core[i].code,b.core[i].code)} | ${cmp(a.core[i].shape,b.core[i].shape)} |`);
  lines.push('',`新增字节码：${join(diff(b.codes,a.codes))}。`,`移除字节码：${join(diff(a.codes,b.codes))}。`,'','## 版本目录的原生文件','',
    incomplete?'原生文件覆盖不完整，以下三项不作增删判断。':'按文件名将 modules 和 app.asar.unpacked 中的同名 EXE、DLL、NODE 合并为哈希集合，可能含未加载的旧副本。',
    `- 新增：${join(diff(Object.keys(m),Object.keys(n)))}`,
    `- 移除：${join(diff(Object.keys(n),Object.keys(m)))}`,
    `- 同名内容有变化：${join(changed)}`,'',
    `未覆盖计数（原包 → 目标）：ASAR 内目标源码目录的链接、外置项或解码失败 ${a.unavailable} → ${b.unavailable}，原生目录缺失或跳过 ${a.native.skipped} → ${b.native.skipped}。`,
    '只检查原包里的 src、webapp、指定 SDK 入口与本地模块文件特征。动态拼接地址、仅运行时下发的 JS/CSS、加密流量和原生 SDK 内部行为不在静态结论中。没有差异不等于无需运行验证。');
  return lines.join('\n')+'\n';
}
if(require.main===module){
  try{
    const args=process.argv.slice(2);let input='E:\\KOOK',base=path.join(__dirname,'baseline-0.113.0.json'),out;
    if(args.includes('--help')){console.log('node review.cjs [安装目录、版本目录或原始 ASAR] [--from 旧版本目录或旧 ASAR] [--out 新报告.md]');process.exit(0)}
    if(args[0]&&!args[0].startsWith('--'))input=args.shift();
    while(args.length){const key=args.shift(),v=args.shift();if(!v)throw Error('缺少参数值');if(key==='--from')base=v;else if(key==='--out')out=v;else throw Error('未知参数 '+key)}
    const a=/\.json$/i.test(base)?JSON.parse(decode(fs.readFileSync(base))):scan(base);const b=scan(input),body=report(a,b);
    if(out){if(!/\.md$/i.test(out))throw Error('仅接受新 .md 路径');fs.writeFileSync(out,body,{flag:'wx',encoding:'utf8'});console.log('已生成：'+path.resolve(out))}else console.log(body);
  }catch(e){console.error('未完成检查：'+e.message);process.exitCode=1}
}
module.exports={scan,report,collect,signals,finish,hash,decode,join,diff};
