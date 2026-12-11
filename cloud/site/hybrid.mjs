/* Hybrid Intelligence: exactly one inference dispatch per submit; no cross-origin local proxy. */
export const isLocalWorkspace=origin=>origin==='http://127.0.0.1:8780';
export function chooseEngine({mode,localWorkspace,localReady,cloudAllowed}){
 if(!['auto','local','cloud','private'].includes(mode))throw Error('Chế độ không hợp lệ.');
 if(mode==='local'||mode==='private'){
  if(!localWorkspace||!localReady)throw Error('Local chưa sẵn sàng. Không gửi dữ liệu lên Cloud.');return 'local';
 }
 if(mode==='auto'&&localWorkspace&&localReady)return 'local';
 if(!cloudAllowed)throw Error('Cần đồng ý gửi tin nhắn lên Cloud trước khi dùng Cloud AI.');
 return 'cloud';
}
export function contextFor(turns,engine,includeLocal,text){
 const eligible=turns.filter(t=>engine==='local'||t.engine==='cloud'||includeLocal);
 const out=eligible.slice(-3).flatMap(t=>[{role:'user',content:t.text.slice(0,1000)},{role:'assistant',content:t.answer.slice(0,1000)}]);
 while(out.reduce((sum,t)=>sum+t.content.length,0)+text.length>6000)out.splice(0,2);
 // Cloud's request limit is UTF-8 bytes, not just JS characters. Keep room for the envelope.
 while(out.length&&new TextEncoder().encode(JSON.stringify({text,history:out,language:'auto',consent:true})).length>11500)out.splice(0,2);
 return out;
}
export async function dispatchHybrid(options,handlers){
 const engine=chooseEngine(options);
 // Intentionally no catch-and-retry across engines. A timeout may mean the request already ran.
 return {engine,result:await handlers[engine]()};
}
const $=id=>document.getElementById(id);
const newThread=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');
export function createHybrid(ctx){
 const local=isLocalWorkspace(location.origin);let thread=newThread(),turns=[],busy=false,epoch=0;
 const msg=(text,type='')=>{$('hybridStatus').textContent=text;$('hybridStatus').className='notice '+type;};
 const element=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
 $('hybridLocalConfig').hidden=!local;
 if(!local){for(const opt of $('hybridMode').options)if(['local','private'].includes(opt.value))opt.disabled=true;$('hybridMode').value='cloud';$('hybridPlace').textContent='GitHub Pages / PWA: Cloud AI. Không kết nối trực tiếp máy cá nhân qua Internet.';}
 function modeUI(){const mode=$('hybridMode').value;const cloud=mode==='cloud'||mode==='auto';$('hybridCloudOptions').hidden=!cloud;if(!cloud){$('hybridConsent').checked=false;$('hybridLocalContext').checked=false;}$('hybridLocalOptions').hidden=!local||mode==='cloud';}
 $('hybridMode').onchange=modeUI;modeUI();
 function render(){const box=$('hybridMessages');box.replaceChildren();if(!turns.length)box.append(element('p','Chưa có lượt Hybrid. Chọn chế độ rồi gửi tin nhắn.','muted'));for(const t of turns){const e=element('article',undefined,'turn');const label=element('div',undefined,'label');label.append(element('strong','Bạn'),element('small',t.engine.toUpperCase()+' · '+t.model,'engine-label'));e.append(label,element('p',t.text,'question'),element('strong','✧ Aura'),element('p',t.answer),element('small',t.saved,'muted'));box.append(e);}box.scrollTop=box.scrollHeight;}
 function lock(value){busy=value;for(const id of ['hybridSend','hybridMode','hybridCheck','hybridNew','hybridCode','hybridConsent','hybridLocalContext','hybridLearn','hybridText','hybridLanguage'])$(id).disabled=value;}
 function localCode(){const c=$('hybridCode').value.trim();if(!local||!/^([a-f0-9]{32})$/.test(c))throw Error('Nhập mã ghép nối 32 ký tự từ CMD AURA Local.');return c;}
 async function bridge(path,p,code){if(!local)throw Error('Local bridge disabled on public web.');const r=await fetch('/hybrid/'+path,{method:'POST',headers:{'Content-Type':'application/json','X-Aura-Connect':code},body:JSON.stringify(p),cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'});let d;try{d=await r.json();}catch{throw Error('Local HTTP '+r.status);}if(!r.ok)throw Error(d.error||'Local HTTP '+r.status);return d;}
 async function probe(code){const s=await bridge('status',{},code);$('hybridHealth').textContent=s.ready?'Local sẵn sàng · '+s.model:'Local chưa sẵn sàng · '+s.reason;return s;}
 $('hybridCheck').onclick=async()=>{if(busy)return;lock(true);try{await probe(localCode());msg('Đã kiểm tra Local. Kiểm tra này không gửi nội dung chat và không dùng quota AI cloud.');}catch(e){$('hybridHealth').textContent='Local chưa được ghép nối';msg(e.message,'error');}finally{lock(false);}};
 $('hybridNew').onclick=()=>{if(busy||!confirm('Bắt đầu ngữ cảnh Hybrid mới? Lịch sử đã lưu ở Local/Cloud không bị xóa.'))return;thread=newThread();turns=[];render();msg('Đã bắt đầu hội thoại mới.');};
 $('hybridForm').onsubmit=async e=>{
  e.preventDefault();if(busy||ctx.isBusy())return;const text=$('hybridText').value.trim();if(!text||text.length>2000)return;
  const mode=$('hybridMode').value,cloudAllowed=$('hybridConsent').checked,includeLocal=$('hybridLocalContext').checked,lang=$('hybridLanguage').value,learn=$('hybridLearn').checked,runEpoch=epoch;
  lock(true);let engine='';try{
   let ready=false,code=null;
   if(local&&mode!=='cloud'){
    // Pairing failure is not a reason to leak a prompt to cloud. Only a successful readiness check may return unavailable.
    code=localCode();const s=await probe(code);ready=s.ready===true;
   }
   engine=chooseEngine({mode,localWorkspace:local,localReady:ready,cloudAllowed});
   if(engine==='cloud'&&!ctx.cloudReady())throw Error('Đăng nhập tài khoản AURA Cloud trước khi dùng Cloud AI.');
   if(runEpoch!==epoch)return;
   const h=contextFor(turns,engine,includeLocal,text);
   msg(engine==='local'?'Đang xử lý bằng Ollama trên máy…':'Đang gửi tới Cloud AI…');
   const {result}=await dispatchHybrid({mode,localWorkspace:local,localReady:ready,cloudAllowed},{local:()=>bridge('chat',{thread,text,language:lang,history:h,learn},code),cloud:()=>ctx.cloudSend({text,language:lang,history:h,consent:true})});
   if(runEpoch!==epoch)return;
   if(typeof result.answer!=='string'||!result.answer.trim())throw Error('Không nhận được câu trả lời hợp lệ.');
   turns.push({text,answer:result.answer,model:result.model||engine,engine,saved:engine==='local'?'Đã lưu SQLite · không tự đồng bộ':result.saved?'Đã lưu Firestore':'Chưa lưu Firestore · giữ câu trả lời trên màn hình'});turns=turns.slice(-40);$('hybridText').value='';render();
   msg(engine==='local'?(result.learning?.warning||'Local hoàn tất. Không tiêu hao quota Cloud AI.'):(result.saved?'Cloud hoàn tất.':'Cloud đã trả lời nhưng lưu lịch sử thất bại. Không tự gửi lại.'),result.learning?.warning||engine==='cloud'&&!result.saved?'error':'ok');
  }catch(err){if(runEpoch===epoch)msg((engine?'Không hoàn tất '+engine.toUpperCase()+': ':'')+(err.message||'Lỗi')+(engine?' · Không tự gọi lại hoặc đổi bộ máy sau lỗi; kiểm tra lịch sử trước khi thử lại.':''),'error');}
  finally{if(runEpoch===epoch){$('hybridConsent').checked=false;$('hybridLocalContext').checked=false;lock(false);}}
 };
 render();
 return {clear(){epoch++;turns=[];thread=newThread();$('hybridText').value='';$('hybridConsent').checked=false;$('hybridLocalContext').checked=false;$('hybridLearn').checked=false;$('hybridCode').value='';$('hybridHealth').textContent='Chưa kiểm tra Local';lock(false);render();msg('Đã xóa ngữ cảnh trên tab, không xóa dữ liệu đã lưu.');},busy:()=>busy};
}
