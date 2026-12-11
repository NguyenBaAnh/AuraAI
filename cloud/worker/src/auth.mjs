// Firebase ID tokens: RS256, trusted Google rotating JWKs, strict project and UID checks.
const KEY_URL='https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
let cache=null, expires=0;
function bytes(s){if(!/^[A-Za-z0-9_-]+$/.test(s))throw Error('invalid base64url');return Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));}
function decode(s){return JSON.parse(new TextDecoder().decode(bytes(s)));}
async function keys(force=false){
  if(!force&&cache&&Date.now()<expires)return cache;
  const res=await fetch(KEY_URL,{headers:{Accept:'application/json'}});
  if(!res.ok)throw Error('key service unavailable');
  const body=await res.json();if(!Array.isArray(body.keys))throw Error('invalid keys');
  const ttl=Math.min(3600,Number(/max-age=(\d+)/.exec(res.headers.get('cache-control')||'')?.[1]||300));
  cache=body.keys;expires=Date.now()+ttl*1000;return cache;
}
export async function verifyIdentity(token, project, getKeys=keys, now=Math.floor(Date.now()/1000)){
  if(typeof token!=='string'||token.length>8192||!project)throw Error('invalid token');
  const parts=token.split('.');if(parts.length!==3)throw Error('invalid token');
  const h=decode(parts[0]),p=decode(parts[1]);
  if(h.alg!=='RS256'||typeof h.kid!=='string'||h.kid.length>200)throw Error('invalid algorithm');
  if(p.aud!==project||p.iss!==`https://securetoken.google.com/${project}`||typeof p.sub!=='string'||!p.sub||p.sub.length>128||!Number.isInteger(p.exp)||p.exp<=now||!Number.isInteger(p.iat)||p.iat>now||!Number.isInteger(p.auth_time)||p.auth_time>now)throw Error('invalid claims');
  let jwk=(await getKeys()).find(k=>k.kid===h.kid&&k.kty==='RSA');
  // Do not fetch keys repeatedly for unrecognized attacker-controlled kid values.
  if(!jwk)throw Error('unknown key');
  const key=await crypto.subtle.importKey('jwk',jwk,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
  if(!await crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,bytes(parts[2]),new TextEncoder().encode(parts.slice(0,2).join('.'))))throw Error('invalid signature');
  return {uid:p.sub,authTime:p.auth_time,expires:p.exp};
}

export async function verifyToken(...args){return (await verifyIdentity(...args)).uid;}
