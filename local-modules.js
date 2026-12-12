// Local module boundaries in the pinned desktop build. No changes to native libraries.
function liteModules(name, opt) {
  if(opt.diagnostics){
    if(name==='log/BuriedPoint')return {writeLog:async()=>undefined};
    if(name==='log/reportLog')return {reportErrorLog:async()=>undefined};
  }
  if(!opt.partners)return;
  const off=()=>{};
  const no=()=>false;
  if(name==='browser_native/native/booster')return {isRunning:no};
  if(name==='browser_native/native/ggplay')return {isGameRuning:no,isSupportArchive:no,getGameParams:()=>({})};
  if(name==='browser_native/native/GGPlayWin')return {GGPlayWin:function(){return {close:off,show:off,focus:off,isDestroyed:()=>true}}};
  if(name==='preload/booster')return {
    on:off,off,setConfig:off,isInstall:no,isRunning:no,getInstallState:()=>0,
    install:async()=>({errorCode:-1}),start:off,getInstallPath:()=>'',stopDownload:off,
    download:off,cleanCache:off,testSpeed:async()=>null,getGameInfo:async()=>null
  };
  if(name==='preload/ggplay')return {on:off,off,start:off,exit:off,isGameRunning:no};
}
