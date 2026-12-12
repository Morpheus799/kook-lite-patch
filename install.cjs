'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),cp=require('node:child_process');
const {hash,utf,check,load,parse,repack,verify,fuses}=require('./asar.cjs');
const {plan}=require('./plan.cjs');
const legacy=require('./legacy31.json');
const filehash=p=>hash(load(p));
const exists=p=>fs.existsSync(p);
function directory(p){const st=fs.lstatSync(p);check(st.isDirectory()&&!st.isSymbolicLink(),'拒绝链接或非目录：'+p);return p}
function safe(p){let q=path.resolve(p);while(true){directory(q);let next=path.dirname(q);if(q===next)break;q=next;}return p}
function locate(input){
  let root=safe(path.resolve(input));const sub=k=>path.join(root,k);
  if(!exists(sub('resources'))){const versions=fs.readdirSync(root,{withFileTypes:true}).filter(x=>x.isDirectory()&&/^app-\d+\.\d+\.\d+$/.test(x.name)).map(x=>x.name).sort((a,b)=>b.localeCompare(a,'en',{numeric:true}));
    check(versions.length,'找不到 app-x.y.z，指定 KOOK 根目录或版本目录');root=directory(sub(versions[0]));}
  const res=directory(sub('resources')),app=path.join(res,'app'),asar=path.join(res,'app.asar'),old=asar+'.kooklite-orig';
  const mode=exists(asar)?'asar':'loose';
  if(mode==='asar')check(!exists(app)&&!exists(old),'ASAR 与解包目录或旧包共存，需人工确认');
  else{directory(app);check(exists(old),'缺少解包前的原件，拒绝操作');}
  const config=fuses(sub('KOOK.exe'));check(mode==='asar'||config.directoryAllowed,'当前宿主不允许解包目录');
  const state=path.join(res,'.kook-lite-v4');if(exists(state))directory(state);
  const manifest=path.join(state,'state.json'),prev=exists(manifest)?JSON.parse(utf(load(manifest,1024*1024))):null;
  if(prev)check(prev.schema===1&&prev.mode===mode&&Array.isArray(prev.items)&&prev.items.length>0&&prev.items.length<=128,'安装状态无效');
  return {root,res,app,asar,old,mode,state,manifest,prev};
}
function location(ctx,name){
  if(ctx.mode==='asar'){check(name==='app.asar','无效归档路径');return ctx.asar}
  check(/^((src|node_modules|webapp)\/)[a-zA-Z0-9_@.\/-]+$/.test(name)&&!name.split('/').some(v=>!v||v.startsWith('.')||v.endsWith('.'))&&/\.(js|html?)$/.test(name),'目标路径非法：'+name);
  const p=path.resolve(ctx.app,name);check(p.startsWith(ctx.app+path.sep),'路径越界');safe(path.dirname(p));return p;
}
function backup(ctx,row){check(/^[0-9a-f]{64}$/.test(row.initial),'备份摘要异常');return path.join(ctx.state,row.initial+'.original')}
function original(ctx){
  const p=ctx.mode==='loose'?ctx.old:ctx.prev?backup(ctx,ctx.prev.items[0]):ctx.asar;
  const b=load(p);const pkg=parse(b);
  check(path.basename(ctx.root)==='app-'+pkg.pkg.version,'版本目录与原包不一致');
  if(ctx.prev)check(ctx.prev.sha===pkg.sha,'原始 ASAR 与已记录摘要不一致');
  return pkg;
}
const is31=src=>src.sha==='f45e62c48b3afc2eb93e310632c61938f415862e465505bd92f65554676a3d2c';
function recognized(ctx,src,key,digest){
  if(ctx.mode==='asar')return digest===src.sha;
  if(hash(src.get(key))===digest||is31(src)&&legacy[key]===digest)return true;
  // Older DSH launches may have added these two tags before this tool runs.
  // Accept only the byte-exact edits and a known pair of original DSH helpers.
  if(!['src/bootstrap.js','webapp/build/index.htm'].includes(key))return false;
  const old=key.startsWith('src/')?"require('./kook-lite-main.js')\r\n"+src.text(key):src.text(key).replace('<head>','<head><script src="./kook-lite.js" data-kook-lite></script>');
  if(hash(old)!==digest)return false;
  return filehash(location(ctx,'src/kook-lite-main.js'))==='178b4b0d2611ba7c4ddacbf45106d4a426098bc0ccc81e8cbbcffba13042f16a'&&filehash(location(ctx,'webapp/build/kook-lite.js'))==='13a1d46206115555f8965ce7e9a1d173ac44698572cb9b0d3d58a40993540e74';
}
function canReplace(ctx,row,h){return [row.initial,row.applied,row.before].includes(h)}
function stateRows(ctx){
  if(!ctx.prev)return [];
  if(ctx.mode==='asar')check(ctx.prev.items.length===1,'归档状态不匹配');
  const seen=new Set();return ctx.prev.items.map(row=>{
    check(!seen.has(row.name),'重复路径');seen.add(row.name);
    const file=location(ctx,row.name),current=filehash(file);
    check(filehash(backup(ctx,row))===row.initial,'初始备份不匹配：'+row.name);
    check(canReplace(ctx,row,current),'存在外部修改，停止：'+row.name);
    return {...row,current};
  });
}
function stage(ctx,asset,opt){
  const src=original(ctx),oldRows=stateRows(ctx),prevByName=new Map(oldRows.map(x=>[x.name,x]));
  check(!src.text(src.pkg.main.replace(/^\.\//,'')).includes('KOOK Lite'),'原始入口已有其他补丁，请先核对');
  const {summary,changes}=plan(src,asset,opt);
  const pending=[];
  function add(name,body){
    const file=location(ctx,name),before=filehash(file),old=prevByName.get(name);
    if(old)check(old.current===before,'准备期间发生修改');
    if(!old)check(recognized(ctx,src,name,before),'未知改动，拒绝覆盖：'+name);
    const initial=old?.initial||before;pending.push({name,initial,before,applied:hash(body),body});
  }
  if(ctx.mode==='asar')add('app.asar',repack(src,changes));
  else{
    const keys=new Set([...(is31(src)?Object.keys(legacy):[]),...changes.keys(),...prevByName.keys()]);
    const touched=['src/bootstrap.js','webapp/build/index.htm'];
    if(!ctx.prev && touched.some(k=>keys.has(k)&&/kook-lite(?:-main)?\.js/.test(utf(load(location(ctx,k))))))summary.warnings.push('发现旧版 DSH 启动器插入的入口，本次从保存的原始归档重新构建；回滚会恢复此前入口。');
    for(const k of keys)add(k,changes.has(k)?Buffer.from(changes.get(k)):src.get(k));
  }
  return {summary,src,changes,pending};
}
function idle(){
  const cmd=path.join(process.env.SystemRoot||'C:\\Windows','System32','tasklist.exe');
  const r=cp.spawnSync(cmd,['/FI','IMAGENAME eq KOOK.exe','/FO','CSV','/NH'],{encoding:'utf8',windowsHide:true,timeout:15000});
  check(r.status===0&&r.stdout?.trim(),'无法确认 KOOK 进程状态，请稍后再试');
  check(!/KOOK\.exe/i.test(r.stdout),'请先从托盘彻底退出 KOOK，再执行安装或回滚。');
}
function durable(p,data){const fd=fs.openSync(p,'wx');try{fs.writeFileSync(fd,data);fs.fsyncSync(fd)}finally{fs.closeSync(fd)}check(filehash(p)===hash(data),'写入后哈希不符：'+p)}
function swap(p,data,expected){
  const temp=p+'.'+crypto.randomUUID()+'.kl-tmp';
  try{durable(temp,data);if(expected)check(filehash(p)===expected,'写入前目标变化：'+p);else check(!exists(p),'目标已存在：'+p);
    fs.renameSync(temp,p);
  }finally{if(exists(temp))fs.unlinkSync(temp)}
}
function lock(ctx,fn){
  if(!exists(ctx.state))fs.mkdirSync(ctx.state);directory(ctx.state);
  const p=path.join(ctx.state,'busy.lock');let fd;
  try{fd=fs.openSync(p,'wx')}catch{throw Error('有其他写入任务或上次异常中断。请检查 '+p)}
  try{fs.writeFileSync(fd,String(process.pid));return fn()}finally{fs.closeSync(fd);fs.unlinkSync(p)}
}
function commit(ctx,job,action,ensureIdle=idle){
  ensureIdle();const rows=job.pending;
  const edits=rows.filter(r=>r.before!==r.applied);
  if(!edits.length)return 0;
  const previous=ctx.prev?load(ctx.manifest,1024*1024):null;
  check(!previous||JSON.stringify(JSON.parse(utf(previous)))===JSON.stringify(ctx.prev),'准备期间状态被更改');
  check(!!ctx.prev===exists(ctx.manifest),'状态发生变化，请重新扫描');
  const record={schema:1,version:job.src.pkg.version,sha:job.src.sha,mode:ctx.mode,action,items:rows.map(({body,...r})=>r)};
  for(const row of rows){
    const p=location(ctx,row.name),bak=backup(ctx,row);check(filehash(p)===row.before,'安装文件已变动：'+row.name);
    if(!exists(bak)){check(row.before===row.initial,'原备份已丢失');durable(bak,load(p))}
    check(filehash(bak)===row.initial,'备份校验失败');
  }
  ensureIdle();
  const done=[];const info=Buffer.from(JSON.stringify(record,null,2));swap(ctx.manifest,info,previous&&hash(previous));
  try{
    for(const row of edits){const p=location(ctx,row.name);const bytes=rows.length>1||row.before!==row.initial?load(p):null;
      swap(p,row.body,row.before);done.push({row,p,bytes});check(filehash(p)===row.applied,'文件回读失败：'+row.name)}
    if(ctx.mode==='asar'&&action==='apply')verify(job.src,job.changes,parse(load(ctx.asar)));
    return edits.length;
  }catch(e){
    let restored=true;
    for(const {row,p,bytes} of done.reverse())try{
      if(bytes||row.before===row.initial){swap(p,bytes||load(backup(ctx,row)),row.applied);check(filehash(p)===row.before,'恢复校验失败')}
      else restored=false;
    }catch{restored=false}
    if(restored&&previous)swap(ctx.manifest,previous,hash(info));
    throw Error(e.message+(restored?'；已恢复本轮更改。':'；需要执行 restore。备份：'+ctx.state));
  }
}
function restorePlan(ctx){
  check(ctx.prev,'没有 Lite 4 的备份，这个操作只撤销 Lite 4。');
  const src=original(ctx),rows=stateRows(ctx);
  const pending=rows.map(r=>{
    check(recognized(ctx,src,r.name,r.initial),'无法验证初始版本：'+r.name);
    return {name:r.name,initial:r.initial,before:r.current,applied:r.initial,body:load(backup(ctx,r))};
  });return {src,pending};
}
module.exports={locate,original,stage,commit,restorePlan,lock,idle,stateRows};
