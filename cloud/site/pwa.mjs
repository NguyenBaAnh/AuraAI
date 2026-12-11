const b=document.getElementById('installPwa'),h=document.getElementById('pwaHint');let pending;
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();pending=e;b.hidden=false;h.textContent='Cài AURA lên thiết bị.';});
b.onclick=async()=>{if(!pending)return;try{await pending.prompt();await pending.userChoice;}finally{pending=null;b.hidden=true;}};
window.addEventListener('appinstalled',()=>{pending=null;b.hidden=true;h.textContent='AURA đã được cài.';});
if(matchMedia('(display-mode: standalone)').matches){h.textContent='Đang chạy dưới dạng ứng dụng.';}
else if(/iPhone|iPad/i.test(navigator.userAgent)){h.textContent='Safari: Chia sẻ → Thêm vào MH chính.';}
if('serviceWorker' in navigator&&location.protocol==='https:')navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'}).catch(()=>{h.textContent='Không đăng ký được chế độ PWA; vẫn có thể chat online.';});
