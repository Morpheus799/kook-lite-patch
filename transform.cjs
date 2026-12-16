'use strict';
const acorn=require('acorn'),{check}=require('./asar.cjs');
const fn=n=>/^(FunctionDeclaration|FunctionExpression|ArrowFunctionExpression)$/.test(n.type);
const id=n=>n?.name??n?.value;
const prop=n=>id(n?.property??n?.key);
const version='window.__KLUpdates?.version===true',web='window.__KLUpdates?.web===true';
const stop=`if(!(${version}))return;`,skip=`if(!(${web}))return {status:"disabled",changed:[],hotVersion:null};`;
// Match the smallest enclosing AST node, never a span between two arbitrary strings.
function editJs(source,file,opt,roles,counts){
  const ast=acorn.parse(source,{ecmaVersion:'latest',allowHashBang:true});
  const src=n=>source.slice(n.start,n.end),plans=[],seen=new Set();
  function edit(a,b,str,label){
    const k=a+'-'+b+'-'+label;if(seen.has(k))return;seen.add(k);
    plans.push({a,b,str,label});counts[label]=(counts[label]||0)+1;
  }
  function replace(n,s,k){check(n,file+' 缺少 '+k);edit(n.start,n.end,s,k)}
  function inject(n,str,k){check(n?.body?.type==='BlockStatement',file+' 函数形态变化：'+k);edit(n.body.start+1,n.body.start+1,str,k)}
  function trace(at){
    const parents=[];
    function visit(n){if(!n||typeof n.type!=='string'||n.start>at||n.end<=at)return;parents.push(n);
      for(const c of Object.values(n)){if(Array.isArray(c)){for(const child of c)visit(child)}else if(c&&typeof c==='object')visit(c)}
    }visit(ast);return parents.reverse();
  }
  const paths=(word)=>{let i=source.indexOf(word);check(i>=0,'缺少特征：'+word);return trace(i)};
  const around=(word,condition)=>{let node=paths(word).find(condition);check(node,'无法确认 '+word+' 的结构：'+file);return node};
  const unit=(word)=>around(word,fn);
  const unique=(word)=>{check(source.indexOf(word)===source.lastIndexOf(word),'重复特征 '+word+'：'+file);return paths(word)};
  if(roles.has('roster')){
    // Only enabled for the reviewed 0.113.0 archive. Module 84540 exports both stores.
    const key='this.resetGuildMuteInfo(t)';
    unique(key);
    check(source.includes('a=i(84540)')&&source.includes('a.newActions.guildUser.addGuild('),'成员存储接口变化');
    const call=around(key,n=>n.type==='CallExpression'&&src(n)===key);
    replace(call,`((async (id,guild)=>{
      if(!id||!guild||guild.guest||guild.type==3||String(guild.id)!==String(id))return;
      const empty=()=>this.currentGuildId===id&&this.isActive(id)&&
        !Object.values(a.newStore.getState().guildUser.guildMap[id]?.channelLinkUserMap||{}).some(ids=>ids?.length);
      await new Promise(resolve=>setTimeout(resolve,1400));
      if(!empty()||this.__klRosterPending===id)return;
      this.__klRosterPending=id;
      try{
        const fresh=await this.getGuildInfoRequest(id);
        if(!empty()||!fresh||fresh.guest||String(fresh.id)!==String(id)||!Array.isArray(fresh.channels))return;
        const populated=c=>c?.type==2&&Array.isArray(c.users)&&c.users.length;
        if(fresh.channels.some(c=>populated(c)||c?.channels?.some(populated))){
          a.newActions.guildUser.addGuild(fresh);
          window.__KOOK_LITE_3__?.count('roster-restored');
        }
      }finally{if(this.__klRosterPending===id)this.__klRosterPending=null}
    })(t,e).catch(()=>window.__KOOK_LITE_3__?.count('roster-error')),${key})`,'roster.retry');
  }
  if(roles.has('logger')&&opt.diagnostics){
    const body=around('errorlog.kookapp.com.cn/e.gif',n=>n.type==='ClassBody');
    check(src(body).includes('experience.kookapp.com.cn/e.gif'),'CDN 日志实现已分离');
    for(const k of ['writeXlog','writeXlogList','writeXlogCDN','writeXlogErrorCDN']){
      const a=body.body.filter(m=>m.type==='MethodDefinition'&&prop(m)===k);check(a.length===1,'日志方法缺失或歧义 '+k);
      const answer=k.includes('CDN')?'return Promise.resolve(new Response(null,{status:204}))':'';
      replace(a[0].value.body,`{window.__KOOK_LITE_3__?.count('${k}');${answer}}`,'logger.'+k);
    }
  }
  if(roles.has('batch')&&opt.diagnostics){
    const n=around('webLogUploadUrl',n=>n.type==='AssignmentExpression'&&prop(n.left)==='default'&&n.right.type==='CallExpression'&&src(n).includes('openLogLoop')&&src(n).includes('processLocalStorageLogs'));
    check(n.end-n.start<12500,'批量日志范围过大');
    replace(n.right,'class {register(){} openLogLoop(){} setUploadUrl(){} writeLog(){} async processLocalStorageLogs(){} clearLocalStorageLogs(){}}','batch');
  }
  if(roles.has('sentry')&&opt.diagnostics){
    const node=around('getServerSentryUrl',fn);check(src(node).includes('GlobalHandlers')&&src(node).includes('dsn:')&&node.body.type==='BlockStatement','Sentry 分包类型变化');
    replace(node.body,'{}','sentry.chunk');
  }
  if(roles.has('main')){
    if(opt.diagnostics){
      const reg=around('init loggerSdk failed',n=>n.type==='LogicalExpression'&&n.operator==='||'&&prop(n.left)==='loggerSdk');
      check(src(reg).includes('setUploadUrl')&&src(reg).includes('register')&&reg.end-reg.start<4000,'日志注册结构变化');
      replace(reg,'(window.loggerSdk={writeLog(){window.__KOOK_LITE_3__?.count("sdk")},openLogLoop(){},register(){},setUploadUrl(){},processLocalStorageLogs:async()=>{},clearLocalStorageLogs(){}})','sdk.register');
      const init=around('[installSentry] init failed',n=>n.type==='CallExpression'&&prop(n.callee)==='catch'&&n.callee.object?.type==='LogicalExpression'&&src(n).includes('set_sentry_userinfo'));
      check(init.end-init.start<4800,'Sentry 绑定范围异常');replace(init,'void 0','sentry.binding');
      for(const m of source.matchAll(/https:\/\/[a-f0-9]+@sentry\.kookapp\.cn\/3/g)){
        const str=trace(m.index).find(n=>n.type==='Literal'&&n.value===m[0]);if(str)replace(str,'""','sentry.dsn');
      }
    }
    if(opt.partners&&source.includes('[installBoosterConfig]')){
      const n=around('[installBoosterConfig]',n=>n.type==='CallExpression'&&fn(n.callee)&&src(n).includes('kook_booster_settings'));
      check(n.end-n.start<2500,'加速器入口范围异常');replace(n,'void 0','booster.init');
    }
    if(opt.gameAndMusicPresence)for(const [url,method] of [['/api/v2/games/activity/','patch'],['/api/v2/games/music-activity','post']]){
      if(!source.includes(url))continue;
      const call=around(url,n=>n.type==='CallExpression'&&prop(n.callee)===method);replace(call,'Promise.resolve()','presence.'+method);
    }
    if(opt.hardwareSurvey&&source.includes('portrait.hardware.cache.v1')){
      const cache=around('REPORT_CACHE_VALID',n=>n.type==='IfStatement'&&n.test.type==='SequenceExpression'&&src(n.test).includes('.read()')&&src(n.test).includes('reportedAt'));
      const seq=cache.test.expressions,idx=seq.findIndex(n=>n.type==='AssignmentExpression'&&n.right.value==='cache');
      check(idx>=2&&seq.slice(0,idx).some(n=>n.type==='AwaitExpression')&&seq[0].right?.value==='exchange'&&source.includes('/api/v3/security/report'),'画像任务不再独立');
      const before=seq.slice(0,idx).map(src).join(';');
      replace(cache,`{${before};window.__KOOK_LITE_3__?.count('survey-skipped');return {status:"skipped",reason:"LOCAL_PRIVACY_OPT_OUT"}}`,'survey');
    }
  }
  if(roles.has('boot')){
    const marker='[CheckUpdate] 开始检查更新';unique(marker);
    const func=unit(marker),statement=around(marker,n=>n.type==='ExpressionStatement');
    const flag=around(marker,n=>n.type==='CallExpression').arguments.find(n=>n.type==='ObjectExpression')?.properties.find(n=>prop(n)==='proactiveUpdate')?.value;
    const done=around('[CheckUpdate] 无主程序新版本',n=>n.type==='IfStatement'&&src(n).includes('module_version'));
    const branch=done.consequent.body?.flatMap(n=>n.expression?.expressions||[n.expression]).find(n=>n?.type==='ConditionalExpression');
    const next=branch?.alternate;
    check(flag?.type==='Identifier'&&next?.type==='CallExpression'&&next.callee.type==='Identifier'&&!next.arguments.length&&func.async&&src(func).includes('isRelaunchProactiveUpdate')&&func.start<done.start&&func.end>done.end,'启动检查的手动分支或正常导航结构变化');
    const guard=`if(!${src(flag)}&&!(${version}))return ${src(next)};`;
    edit(statement.start,statement.start,guard,'update.start');
    const awaited=around('.getUpdateVersion',n=>n.type==='VariableDeclaration'&&src(n).includes('await'));
    check(awaited.start>statement.end-1&&awaited.end<=done.start,'更新检查时序异常');edit(awaited.end,awaited.end,';'+guard,'update.response');
  }
  if(roles.has('background')){
    for(const [label,marker] of [['poll','[checkUpdate] start'],['download','[startSilentUpdate]'],['found','[hasNewVersionCheckCPU]'],['module','[startModuleUpdate]'],['moduleFound','[hasNewModuleVersion]'],['failed','[error] 静默更新失败'],['retry','[CPUBusying] retry']]){
      const n=label==='retry'?around(marker,n=>n.type==='ArrowFunctionExpression'&&src(n).includes('startGetCpuStatus')):unit(marker);
      check(n.end-n.start<3700&&n.type==='ArrowFunctionExpression','自动下载函数位置异常 '+label);inject(n,stop,'update.'+label);
    }
    const result=around('[checkUpdate] result',n=>n.type==='IfStatement'&&n.test.type==='SequenceExpression');
    const first=result.test.expressions[0];check(prop(first.left)==='checkingupdate','更新状态标志不匹配');
    edit(result.start,result.start,`if(!(${version})){${src(first)};return;}`,'update.backgroundReply');
  }
  if(roles.has('detect')){
    const detect=unit('detect called before bindIO');check(src(detect).includes('fetchLatest')&&src(detect).includes('hotVersion'),'热更新检测结构变化');
    inject(detect,`if(!(${web}))return Promise.resolve({status:"disabled",changed:[],hotVersion:null});`,'hot.detect');
    const reply=around('empty hot-module response',n=>n.type==='IfStatement');
    check(reply.start>detect.start&&reply.end<detect.end,'热更新响应处理范围异常');edit(reply.start,reply.start,skip,'hot.reply');
    if(roles.has('main')){
      const obj=around('detect called before bindIO',n=>n.type==='ObjectExpression'&&n.properties.some(k=>prop(k)==='ingest'));
      const ingest=obj.properties.find(k=>prop(k)==='ingest').value;check(ingest.params[0]?.type==='Identifier','ingest 参数变化');
      inject(ingest,`window.__KLUpdates?.remember(${src(ingest.params[0])});`,'hot.memo');
    }
  }
  if(roles.has('main')&&roles.has('detect')){
    const cold=around('hot module map empty',n=>n.type==='FunctionDeclaration'&&n.async&&src(n).includes('api.hotModule'));
    const fallback=cold.body.body.find(n=>n.type==='VariableDeclaration'&&src(n).includes('setRemoteEntryUrlMap'))?.declarations[0];
    check(fallback?.id.type==='Identifier'&&fallback.init?.type==='ArrowFunctionExpression','找不到版本自带 Web 资源回退');
    const cond=fallback.init.body.body.find(n=>n.type==='VariableDeclaration'&&src(n).includes('isDev()'))?.declarations[0]?.init;
    check(cond?.type==='ConditionalExpression'&&cond.alternate.type==='MemberExpression','Web 内置映射变化');
    replace(cond.alternate,`(${web}?${src(cond.alternate)}:window.__KLUpdates?.pinned(${src(cond.alternate)})??${src(cond.alternate)})`,'hot.pinned');
    const gate=cold.body.body.find(n=>n.type==='IfStatement'&&src(n).includes('.isLogin()'));
    const resp=around('hot module map empty',n=>n.type==='IfStatement');check(gate&&src(gate).includes(fallback.id.name+'()'),'未确认模块加载入口');
    for(const [n,k] of [[gate,'init'],[resp,'after']])edit(n.start,n.start,`if(!(${web}))return void ${fallback.id.name}();`,'hot.'+k);
    const timer=around('[hotupdate] detect failed',n=>n.type==='FunctionDeclaration'&&src(n).includes('setInterval('));
    const assign=around('[hotupdate] detect failed',n=>n.type==='AssignmentExpression'&&prop(n.right.callee)==='setInterval');
    const flush=around('flushDeferred crashed',n=>n.type==='FunctionDeclaration'&&src(n).includes('enqueuedAt'));
    const batch=src(flush).match(/\{batch:\w+,enqueuedAt:\w+\}=([\w$]+)/)?.[1];
    check(batch&&assign.left.type==='Identifier'&&timer.end-timer.start<1200,'热更新定时器结构变化');
    const handle=assign.left.name;
    replace(timer.body,`{const klSync=()=>{if(!(${web})){if(${handle}!=null)window.clearInterval(${handle});${handle}=null;${batch}=null;return;} ${src(timer.body)}};window.__KLUpdates?.listen(k=>{if(k==='web')klSync()});klSync()}`,'hot.interval');
    const apply=around('judge DEMOTED',n=>n.type==='FunctionDeclaration'&&n.async&&src(n).includes('swapRemote'));
    inject(apply,`if(!(${web})){${batch}=null;return 'noop'}`,'hot.apply');
    inject(flush,`if(!(${web})){${batch}=null;return Promise.resolve('noop')}`,'hot.flush');
  }
  let out=source,last=source.length;
  for(const {a,b,str,label} of plans.sort((x,y)=>y.a-x.a)){
    check(b<=last&&a<b+1,'修改区域冲突 '+file+' '+label);out=out.slice(0,a)+str+out.slice(b);last=a;
  }
  if(plans.length)acorn.parse(out,{ecmaVersion:'latest'});return out;
}
module.exports={editJs};
