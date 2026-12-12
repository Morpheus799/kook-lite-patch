// Optional local cache audit. Keep only aggregated static resource fingerprints.
'use strict';
const fs=require('node:fs'),path=require('node:path'),z=require('node:zlib');
const {collect,signals,finish,hash,decode,join,diff}=require('./review.cjs');
const read=f=>fs.readFileSync(f);
function scanCache(){
  const root=path.join(process.env.APPDATA,'KOOK','Cache','Cache_Data');
  const blocks=new Map();
  function load(n){
    if(!blocks.has(n)){
      const p=path.join(root,'data_'+n),st=fs.lstatSync(p);
      if(!st.isFile()||st.size>192*1024*1024)throw Error('缓存块不可用');
      blocks.set(n,read(p));
    }return blocks.get(n);
  }
  function data(addr,size){
    const type=(addr>>>28)&7,idx=(addr>>>16)&255;
    if(type===0){const f=path.join(root,'f_'+(addr&0xfffffff).toString(16).padStart(6,'0'));const st=fs.lstatSync(f);if(!st.isFile()||st.size!==size)throw Error('缓存变化');return read(f)}
    if(type<2||type>4||idx>10)throw Error('块类型未知');
    const bytes=[0,0,256,1024,4096][type],start=8192+(addr&65535)*bytes;
    if(size>bytes*4)throw Error('块长度不符');return load(idx).subarray(start,start+size);
  }
  const index=load(1);if(index.readUInt32LE(0)!==0xc104cac3||index.readUInt32LE(12)!==256)throw Error('缓存格式变化，无法判断');
  const all=signals(),seen=new Set(),classes=new Set(),modules=new Set();let failed=0,entries=0,total=0;
  for(let i=8192;i+256<=index.length;i+=256){
    const n=index.readUInt32LE(i+32);if(n<12||n>640||index.readInt32LE(i+20)!==0)continue;
    const key=index.subarray(i+96,i+96+n).toString('latin1');
    const match=key.match(/https:\/\/img\.kookapp\.cn\/(?:mf-assets\/v1\/)?(\w+_new|base|discover|guild|mall|settings|voice_runtime|voice_panel|thread|tutorial|gift|order_tracker)\/[A-Za-z0-9_.\/-]+\.(?:js|css)(?:\?|$)/);
    if(!match)continue;
    const size=index.readUInt32LE(i+44),addr=index.readUInt32LE(i+60);if(!size||!addr||size>8e6){failed++;continue}
    try{
      let b=data(addr,size);if(b.length!==size)throw Error('截断');
      if(b[0]===31&&b[1]===139)b=z.gunzipSync(b,{maxOutputLength:32e6});
      total+=b.length;if(total>384e6)throw Error('cache budget');
      const str=decode(b);if(str.includes('\0')||str.startsWith('<'))throw Error('格式不符');
      const id=hash(b);entries++;modules.add(match[1]);if(seen.has(id))continue;seen.add(id);
      collect(all,str);
      for(const m of str.matchAll(/(?:[."'`])([a-z][a-z0-9_-]{2,72})/g))if(/(?:^|[-_])(?:ads?|promotion|marketing|sponsor|xunyou|xubei|advertising|advertisement|accelerator)(?:[-_]|$)/.test(m[1]))classes.add(m[1]);
    }catch{if(total>384e6)throw Error('缓存过大');failed++}
  }
  if(!seen.size)throw Error('未读到适用的缓存资源，不能判断变化');
  return {unique:seen.size,entries,failed,modules:[...modules].sort(),signals:finish(all),classes:[...classes].sort(),hashes:[...seen].sort()};
}
function compare(a,b){
  const lines=['# KOOK 远程组件缓存差异','',`本机可读取 ${b.entries} 个静态缓存条目，按内容去重 ${b.unique} 份；未解析 ${b.failed} 项。以下仅与已知功能特征对比。`,'',
    `- 新见模块目录：${join(diff(b.modules,a.modules))}`,
    `- 新见相关接口：${join(diff(b.signals.paths,a.signals.paths))}`,
    `- 新见相关主机：${join(diff(b.signals.hosts,a.signals.hosts))}`,
    `- 新见行为标记：${join(diff(b.signals.flags,a.signals.flags))}`,
    `- 新见广告和合作样式候选：${join(diff(b.classes,a.classes))}`,'',
    '只读取本机 KOOK 缓存中指定 img.kookapp.cn 模块的 JS/CSS 条目；历史与当前模块可能并存，缺失可能源自缓存淘汰。新见表示本机快照差异，不证明新增功能或线上启用。命中名称可能是正常业务。'];
  return lines.join('\n')+'\n';
}
if(require.main===module){try{const a=JSON.parse(decode(read(path.join(__dirname,'cache-baseline.json')))),b=scanCache();console.log(compare(a,b))}catch(e){console.error('检查不完整：'+e.message);process.exitCode=1}}
module.exports={scanCache,compare};
