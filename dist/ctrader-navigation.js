window.addEventListener('storage',event=>{
  if (event.key==='ctrader-connection-change') location.reload();
});
window.addEventListener('pageshow',event=>{
  if (event.persisted) location.reload();
});
document.addEventListener('visibilitychange',()=>{
  if (document.visibilityState==='visible') loadSymbolDirectory();
});

window.addEventListener('pagehide',saveTabSnapshot);
