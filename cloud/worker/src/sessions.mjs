// AURA application sessions are separate from Firebase refresh tokens.
// Only SHA-256 hashes are stored in D1. Raw secrets are never returned by list.
export const TTL=24*60*60, RECENT=300, MAX_ACTIVE=12, MAX_DAILY=20;
export class SessionError extends Error {
  constructor(status,code,message){super(message);this.status=status;this.code=code;}
}
const invalid=()=>new SessionError(401,'SESSION_INVALID','Phiên AURA đã hết hạn hoặc bị thu hồi. Đăng nhập lại.');
const hex=b=>Array.from(b,x=>x.toString(16).padStart(2,'0')).join('');
const digest=async token=>hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))));
function nameOf(raw){
  if(typeof raw!=='string')throw new SessionError(400,'BAD_DEVICE','Tên thiết bị không hợp lệ.');
  const name=raw.trim();if(!name||name.length>80||/[\u0000-\u001f\u007f]/.test(name))throw new SessionError(400,'BAD_DEVICE','Tên thiết bị phải từ 1 đến 80 ký tự.');return name;
}
export async function createSession(db,identity,p,now){
  if(!Number.isInteger(identity.authTime)||identity.authTime>now||now-identity.authTime>RECENT)throw new SessionError(401,'RECENT_LOGIN','Vui lòng đăng nhập lại bằng mật khẩu để tạo phiên mới.');
  const name=nameOf(p?.name),id=crypto.randomUUID(),secret=hex(crypto.getRandomValues(new Uint8Array(32))),hash=await digest(secret),expiry=now+TTL,dayStart=Math.floor(now/86400)*86400;
  // Single atomic INSERT. Retain recent revoked sessions for daily creation cap.
  const row=await db.prepare(`INSERT INTO aura_sessions(id,uid,token_hash,name,auth_time,created_at,last_seen,expires_at)
    SELECT ?,?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM aura_sessions WHERE uid=? AND revoked_at IS NULL AND expires_at>?)<?
    AND (SELECT COUNT(*) FROM aura_sessions WHERE uid=? AND created_at>=?)<?
    AND NOT EXISTS (SELECT 1 FROM aura_sessions WHERE uid=? AND auth_time=?) RETURNING id`)
    .bind(id,identity.uid,hash,name,identity.authTime,now,now,expiry,identity.uid,now,MAX_ACTIVE,identity.uid,dayStart,MAX_DAILY,identity.uid,identity.authTime).first();
  if(!row)throw new SessionError(429,'SESSION_LIMIT','Đã đạt giới hạn phiên AURA (12 đang hoạt động hoặc 20 phiên mới/ngày UTC). Hoặc lần xác thực này đã cấp phiên; đăng nhập lại sau vài giây.');
  return {id,secret,expiresAt:expiry};
}
export async function requireSession(db,identity,secret,now){
  if(!/^[a-f0-9]{64}$/.test(secret||''))throw invalid();
  const hash=await digest(secret);
  const row=await db.prepare('SELECT id, uid, name, auth_time, created_at, last_seen, expires_at, revoked_at FROM aura_sessions WHERE token_hash=? AND uid=?').bind(hash,identity.uid).first();
  if(!row||row.revoked_at!==null||row.expires_at<=now||row.auth_time!==identity.authTime)throw invalid();
  // Throttle activity updates to one per five minutes; do not refresh expiry.
  if(now-row.last_seen>=300)await db.prepare('UPDATE aura_sessions SET last_seen=? WHERE id=? AND uid=? AND revoked_at IS NULL').bind(now,row.id,identity.uid).run();
  return row;
}
export async function listSessions(db,uid,current,now){
  const result=await db.prepare('SELECT id,name,created_at,last_seen,expires_at,revoked_at FROM aura_sessions WHERE uid=? ORDER BY created_at DESC LIMIT 80').bind(uid).all();
  return {current:current.id,sessions:(result.results||[]).map(r=>({...r,state:r.revoked_at!==null?'revoked':r.expires_at<=now?'expired':'active'}))};
}
export async function revokeSession(db,uid,id,now){
  if(typeof id!=='string'||!/^[a-f0-9-]{36}$/.test(id))throw new SessionError(400,'BAD_SESSION','Phiên không hợp lệ.');
  const row=await db.prepare('UPDATE aura_sessions SET revoked_at=COALESCE(revoked_at,?) WHERE id=? AND uid=? RETURNING id').bind(now,id,uid).first();
  if(!row)throw new SessionError(404,'NOT_FOUND','Không tìm thấy phiên.');return {revoked:true,id};
}
export async function revokeOthers(db,uid,current,now){
  const r=await db.prepare('UPDATE aura_sessions SET revoked_at=? WHERE uid=? AND id<>? AND revoked_at IS NULL AND expires_at>?').bind(now,uid,current.id,now).run();
  return {revoked:r.meta?.changes||0};
}
