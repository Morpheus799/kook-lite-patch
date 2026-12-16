'use strict';
const fs=require('node:fs'),path=require('node:path'),tty=require('node:readline/promises');
const {check,load,utf}=require('./asar.cjs'),{options}=require('./plan.cjs');
const {locate,original,stage,commit,restorePlan,lock,idle,stateRows}=require('./install.cjs');
const review=require('./review.cjs'),cacheReview=require('./cache-review.cjs');
const baseline=require('./baseline-0.113.0.json'),remote=require('./cache-baseline.json');
const assets=typeof KL_ASSETS==='undefined'?null:KL_ASSETS;
const asset=k=>assets?assets[k]:utf(load(path.join(__dirname,k),1e6));
const defaultRoot='E:\\KOOK';
function describe(j,ctx){const s=j.summary;
 const changed=j.pending.filter(r=>r.before!==r.applied).length;
 return [`KOOK ${s.version} · ${ctx.mode==='asar'?'原包模式':'旧版解包兼容模式'}`,`位置：${ctx.root}`,`原包：${s.sha}`,`检测到 ${s.callCount} 处 Xlog 家族调用文本；本次规则生成 ${j.changes.size} 个修改成员，待写入 ${changed} 个磁盘文件。`,
 ...Object.entries(s.roles).map(([role,names])=>`  ${role}: ${names.map(f=>path.basename(f)).join(', ')}`),
 ...s.warnings.map(w=>'注意：'+w),`已识别但未自动禁用的接口候选：${s.candidates.join('、')||'无'}`,
 '运行前请确认客户端来自可信渠道。仅修改本机文件；不保证原生 SDK 或动态内容全面覆盖。'].join('\n')}
function audit(ctx,source,job,err){
 const file=ctx.mode==='loose'?ctx.old:ctx.prev?path.join(ctx.state,ctx.prev.items[0].initial+'.original'):ctx.asar;
 const parts=['# KOOK Lite 4.0.1 · 只读兼容报告','',job?'## 生成成功，尚未写入':'## 不可自动适配，已停止','',job?describe(job,ctx):String(err?.message||err),''];
 if(job){parts.push('','| 目标 | 文件 |','|---|---|',...job.summary.report.map(r=>`| ${r.role} | ${review.join([r.file])} |`),'',`修改点：${Object.keys(job.summary.counts).join('、')}`,'')}
 try{const b=review.scan(file,ctx.res);check(b.sha===source.sha,'扫描期间文件变化');parts.push(review.report(baseline,b))}catch(e){parts.push('包差异检查不完整：'+e.message)}
 try{parts.push(cacheReview.compare(remote,cacheReview.scanCache()))}catch(e){parts.push('远程缓存快照不可用：'+e.message)}
 return parts.join('\n');
}
function argsOf(args){let cfg={action:args.shift()||'menu',root:defaultRoot};while(args.length){const key=args.shift();check(['--root','--approve','--out','--options'].includes(key)&&args.length,'未知或缺少参数：'+key);cfg[key.slice(2)]=args.shift()}return cfg}
async function run(){
 const cfg=argsOf(process.argv.slice(2)),menu=cfg.action==='menu';
 if(['-h','--help','help'].includes(cfg.action))return console.log('KOOK Lite 4.0.1  |  scan / apply / status / restore  [--root 安装目录] [--out 新报告.md] [--options 选项.json] [--approve 原包SHA256]');
 let rl;if(menu){if(!process.stdin.isTTY){cfg.action='scan'}else{rl=tty.createInterface({input:process.stdin,output:process.stdout})}}
 try{
  console.log('KOOK Lite 4.0.1  |  Windows x64  |  离线动态适配');
  if(rl){const p=(await rl.question('KOOK 安装目录 [回车使用 E:\\KOOK，可拖入文件夹]：')).trim();if(p)cfg.root=p.replace(/^"(.*)"$/,'$1');
   const op=(await rl.question('1 检查并生成报告   2 检查并应用   3 查看状态   4 回滚   0 退出\n选择 [1]：')).trim()||'1';if(op==='0')return;
   cfg.action=({1:'scan',2:'apply',3:'status',4:'restore'})[op];}
  check(['scan','apply','restore','status'].includes(cfg.action),'用 --help 查看命令');
  const ctx=locate(cfg.root);
  if(cfg.action==='status'){
    const source=original(ctx),rows=stateRows(ctx);console.log(ctx.root,'\n原包 SHA-256:',source.sha);
    console.log(rows.length===0?'没有 4.0 安装记录。':rows.every(r=>r.current===r.initial)?'已恢复首次应用前的状态。':ctx.prev.action==='apply'&&rows.every(r=>r.current===r.applied)?'4.0 已安装，回读与备份校验通过。':'安装未完成，请先 restore 或重新 apply。');return;
  }
  if(cfg.action==='restore'){
    const job=restorePlan(ctx);console.log('还原 '+ctx.root+' 至首次应用 Lite 4.0 前的内容。');
    if(rl&&(await rl.question('输入 YES 确认：')).trim()!=='YES')return;
    idle();console.log('恢复并校验 '+lock(ctx,()=>commit(ctx,job,'restore'))+' 个文件。');return;
  }
  const opt=options(cfg.options?utf(load(cfg.options,32768)):null,asset('options.json'));
  let job,err;try{job=stage(ctx,asset,opt)}catch(e){err=e}
  if(job)console.log(describe(job,ctx));
  if(cfg.out||rl||cfg.action==='scan'||!job?.summary.known){
    const source=job?.src||original(ctx);const md=audit(ctx,source,job,err);
    if(rl||cfg.out){const out=path.resolve(cfg.out||path.join(assets?path.dirname(process.execPath):__dirname,'KOOK-'+source.pkg.version+'-'+Date.now()+'.md'));
      check(/\.md$/i.test(out)&&!out.toLowerCase().startsWith(ctx.res.toLowerCase()+path.sep),'请指定安装资源目录以外的新 .md 文件');fs.writeFileSync(out,md,{encoding:'utf8',flag:'wx'});console.log('报告：'+out)}
    else console.log(md.split('\n').filter(l=>/^- (新增|新见|新进入|消失)|^远程缓存快照不可用|^包差异检查不完整/.test(l)).join('\n'));
  }
  if(err)throw err;
  if(cfg.action==='scan')return;
  if(job.pending.every(r=>r.before===r.applied))return console.log('已是目标状态，无需写入。');
  if(rl){const confirm=job.summary.known?'YES':job.summary.sha.slice(0,12);if((await rl.question(`先查阅报告。确认应用请输入 ${confirm}，其他输入取消：`)).trim()!==confirm)return;}
  else check(job.summary.known||cfg.approve===job.summary.sha,'新原包需要先检查报告，再传入 --approve 完整原包SHA256。');
  idle();const count=lock(ctx,()=>commit(ctx,job,'apply'));console.log(`已写入并验证 ${count} 个文件；初始备份：${ctx.state}。请正常启动 KOOK 验证。`);
 }catch(e){if(!rl)throw e;console.error('未完成：'+e.message);process.exitCode=1}
 finally{if(rl){await rl.question('按回车退出。');rl.close()}}
}
run().catch(e=>{console.error('未完成：'+e.message);process.exitCode=1});
