'use strict';
const fs=require('node:fs'),crypto=require('node:crypto');
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const utf=b=>new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(b);
function check(v,msg){if(!v)throw new Error(msg)}
function load(f,max=512*1024*1024){const st=fs.lstatSync(f);check(st.isFile()&&!st.isSymbolicLink()&&st.size<=max,'文件类型或大小异常：'+f);return fs.readFileSync(f)}
function parse(buf){
  const base=8+buf.readUInt32LE(4),n=buf.readUInt32LE(12);
  check(buf.readUInt32LE(0)===4&&buf.readUInt32LE(8)+12===base&&n<32*1024*1024&&base>=n+16&&base<=buf.length&&base-n-16<4,'ASAR 头格式不受支持');
  const tree=JSON.parse(utf(buf.subarray(16,16+n))),entries=new Map(),lower=new Set();let total=0;
  function walk(dir,prefix,depth){
    check(depth<=45&&dir.files&&typeof dir.files==='object','目录格式异常');
    for(const [k,v] of Object.entries(dir.files)){
      const key=prefix+k;
      check(k&&!/[\\/:\x00-\x1f]|[. ]$/.test(k)&&!lower.has(key.toLowerCase()),'无效或重名 ASAR 条目 '+key);
      lower.add(key.toLowerCase());if(v.files){walk(v,key+'/',depth+1);continue}
      if(v.link||v.unpacked)continue;
      const pos=base+Number(v.offset??0);check(Number.isSafeInteger(pos)&&pos>=base&&Number.isSafeInteger(v.size)&&v.size>=0&&pos+v.size<=buf.length,'ASAR 成员越界：'+key);
      total+=v.size;check(total<=buf.length,'ASAR 成员总大小异常');
      entries.set(key,{node:v,bytes:buf.subarray(pos,pos+v.size)});
    }
  }
  walk(tree,'',0);
  function get(k){check(entries.has(k),'包中未找到 '+k);return entries.get(k).bytes}
  const text=k=>utf(get(k));const pkg=JSON.parse(text('package.json').replace(/^\uFEFF/,''));
  check(/^kook$/i.test(pkg.name)&&/^\d+\.\d+\.\d+/.test(pkg.version)&&pkg.main,'目标不是受支持的 KOOK 客户端');
  return {tree,entries,get,text,pkg,sha:hash(buf)};
}
function repack(bundle,changes){
  const all=[];let offset=0;
  for(const [k,{node,bytes}] of bundle.entries){
    const b=changes.has(k)?Buffer.from(changes.get(k)):bytes;
    node.offset=String(offset);node.size=b.length;offset+=b.length;all.push(b);
    if(changes.has(k)&&node.integrity){
      const {algorithm,blockSize}=node.integrity;
      check(algorithm==='SHA256'&&Number.isSafeInteger(blockSize)&&blockSize>=1024,'不支持的成员校验格式');
      node.integrity.hash=hash(b);node.integrity.blocks=[];
      for(let p=0;p<b.length;p+=blockSize)node.integrity.blocks.push(hash(b.subarray(p,p+blockSize)));
    }
  }
  const json=Buffer.from(JSON.stringify(bundle.tree)),head=Buffer.alloc((16+json.length+3)&~3);
  head.writeUInt32LE(4);head.writeUInt32LE(head.length-8,4);head.writeUInt32LE(head.length-12,8);head.writeUInt32LE(json.length,12);json.copy(head,16);
  const out=Buffer.concat([head,...all]);verify(bundle,changes,parse(out));return out;
}
function verify(source,changes,actual){
  check(source.entries.size===actual.entries.size,'ASAR 条目数不符');
  for(const [k,{bytes}] of source.entries)check(actual.get(k).equals(changes.has(k)?Buffer.from(changes.get(k)):bytes),'成员回读失败：'+k);
}
function fuses(exe){
  const b=load(exe),mark=Buffer.from('dL7pKGdnNz796PbbjQWNKmHXBZaB9tsX'),pos=b.indexOf(mark),start=pos+mark.length;
  check(pos>=0&&pos===b.lastIndexOf(mark)&&b[start]===1&&b[start+1]>=6,'无法可靠识别 Electron 加载配置');
  check(b[start+6]===48,'客户端启用了包完整性保护或格式未知，停止写入');
  return {directoryAllowed:b[start+7]===48};
}
module.exports={hash,utf,check,load,parse,repack,verify,fuses};
