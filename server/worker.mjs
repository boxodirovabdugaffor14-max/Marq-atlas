const cookieKey = '__Host-marq-session';
const lifetime = 30 * 24 * 60 * 60;
const headers = {
  'Cache-Control':'private, no-store',
  'X-Content-Type-Options':'nosniff',
  'Referrer-Policy':'strict-origin-when-cross-origin',
};
function json(data,status=200,cookie) {
  return Response.json(data,{status,headers:{...headers,...(cookie ? {'Set-Cookie':cookie} : {})}});
}
function sessionCookie(value,seconds) {
  return cookieKey + '=' + value + '; Max-Age=' + seconds + '; Path=/; HttpOnly; Secure; SameSite=Lax';
}
const epoch = () => Math.floor(Date.now()/1000);
const hex = bytes => Array.from(bytes,b => b.toString(16).padStart(2,'0')).join('');
const hashToken = async token => hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))));
function identity(request) {
  return request.headers.get('oai-authenticated-user-id') || null;
}
async function sessionHash(request) {
  const cookie = request.headers.get('Cookie')?.split(';').map(value => value.trim())
    .find(value => value.startsWith(cookieKey+'='))?.slice(cookieKey.length+1);
  return /^[0-9a-f]{64}$/.test(cookie ?? '') ? hashToken(cookie) : null;
}
async function account(db,request,identify) {
  const userId = await identify(request);
  const hash = userId ? await sessionHash(request) : null;
  if (!hash) return null;
  const record = await db.prepare('SELECT name FROM marq_accounts JOIN marq_sessions USING (user_id) WHERE token_hash = ? AND user_id = ? AND expires_at > ?')
    .bind(hash,userId,epoch()).first();
  return record ? { name:record.name,userId } : null;
}
async function favorites(db,userId) {
  const {results} = await db.prepare('SELECT car_id FROM marq_favorites WHERE user_id = ? ORDER BY car_id')
    .bind(userId).all();
  return results.map(row=>row.car_id);
}
async function bodyOf(request) {
  if (!request.headers.get('Content-Type')?.startsWith('application/json')) return null;
  const reader = request.body?.getReader();
  if (!reader) return null;
  try {
    let size = 0;
    const decoder = new TextDecoder();
    let text = '';
    for (;;) {
      const {done,value} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 2048) { await reader.cancel(); return null; }
      text += decoder.decode(value,{stream:true});
    }
    const data = JSON.parse(text + decoder.decode());
    return data && typeof data === 'object' && !Array.isArray(data) ? data : null;
  } catch { return null; }
}
async function register(db,request,body,ids,identify) {
  const userId = await identify(request);
  if (!userId) return json({error:'providerRequired'},401);
  if (!body || !['login','register'].includes(body.action)) return json({error:'badRequest'},400);
  const profile = await db.prepare('SELECT name FROM marq_accounts WHERE user_id = ?').bind(userId).first();
  if (!profile && body.action === 'login') return json({error:'profileMissing'},404);
  const name = typeof body.name === 'string' ? body.name.trim().replace(/\s+/g,' ') : '';
  if (!profile && (name.length < 2 || name.length > 60)) return json({error:'badName'},400);
  const pending = typeof body.car === 'string' && ids.has(body.car) ? body.car : null;
  const token = hex(crypto.getRandomValues(new Uint8Array(32)));
  const previous = await sessionHash(request);
  const now = epoch();
  const writes = [];
  if (!profile) writes.push(db.prepare('INSERT INTO marq_accounts (user_id, name) VALUES (?, ?) ON CONFLICT (user_id) DO NOTHING').bind(userId,name));
  writes.push(db.prepare('DELETE FROM marq_sessions WHERE user_id = ? AND (expires_at <= ? OR token_hash = ?)').bind(userId,now,previous));
  writes.push(db.prepare('INSERT INTO marq_sessions VALUES (?, ?, ?)').bind(await hashToken(token),userId,now+lifetime));
  if (pending) writes.push(db.prepare('INSERT OR IGNORE INTO marq_favorites VALUES (?, ?)').bind(userId,pending));
  await db.batch(writes);
  return json({name:(await db.prepare('SELECT name FROM marq_accounts WHERE user_id = ?').bind(userId).first()).name,favorites:await favorites(db,userId)},200,sessionCookie(token,lifetime));
}
async function api(db,request,path,url,ids,identify) {
  if (!db) return json({error:'unavailable'},503);
  if (request.method === 'GET' && path === '/api/account') {
    const session = await account(db,request,identify);
    return session ? json({name:session.name,favorites:await favorites(db,session.userId)}) : json({name:null,favorites:[]});
  }
  if (request.method !== 'POST' || !['/api/account','/api/favorite','/api/logout'].includes(path)) return json({error:'badRequest'},404);
  if (request.headers.get('Origin') !== url.origin || request.headers.get('Sec-Fetch-Site') === 'cross-site') return json({error:'badRequest'},403);
  if (path === '/api/logout') {
    const userId = await identify(request);
    const hash = userId ? await sessionHash(request) : null;
    if (hash) await db.prepare('DELETE FROM marq_sessions WHERE token_hash = ? AND user_id = ?').bind(hash,userId).run();
    return json({ok:true},200,sessionCookie('',0));
  }
  const body = await bodyOf(request);
  if (path === '/api/account') return register(db,request,body,ids,identify);
  const session = await account(db,request,identify);
  if (!session) return json({error:'loginNeeded'},401);
  if (!body || !ids.has(body.id) || typeof body.saved !== 'boolean') return json({error:'badRequest'},400);
  const statement = body.saved ? 'INSERT OR IGNORE INTO marq_favorites VALUES (?, ?)' : 'DELETE FROM marq_favorites WHERE user_id = ? AND car_id = ?';
  await db.prepare(statement).bind(session.userId,body.id).run();
  return json({favorites:await favorites(db,session.userId)});
}
export function makeWorker(page,ids,identify = identity) {
  return { async fetch(request,env) {
    const url = new URL(request.url);
    const path = url.pathname;
    if (path === '/account/continue' && request.method === 'GET') {
      const target = url.searchParams.get('return_to') || '';
      const destination = /^\/#(?:register|login)(?:\?car=[a-z0-9-]+)?$/.test(target) ? target : '/#login';
      return new Response(null,{status:303,headers:{...headers,Location:'/signin-with-chatgpt?return_to=' + encodeURIComponent(destination)}});
    }
    if (path.startsWith('/api/')) {
      try { return await api(env.DB,request,path,url,ids,identify); }
      catch (error) { console.error('MARQ account operation failed',error.name); return json({error:'unavailable'},503); }
    }
    if (['/','/index.html','/register','/login'].includes(path) && ['GET','HEAD'].includes(request.method)) {
      const body = request.method === 'HEAD' ? null : page;
      return new Response(body,{headers:{...headers,'Content-Type':'text/html; charset=utf-8'}});
    }
    return new Response('Not found',{status:404,headers});
  }};
}
