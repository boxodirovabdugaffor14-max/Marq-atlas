import { createHash } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { openDatabase } from '../server/postgres.mjs';
import { makeWorker } from '../server/worker.mjs';
import vehicleIds from './vehicle-ids.json' with { type:'json' };

const routes = new Set(['account','favorite','logout','email-code']);
const ids = new Set(vehicleIds);
const noCache = {'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
let db;
const answer = (res,status,data) => res.writeHead(status,{...noCache,'Content-Type':'application/json'}).end(JSON.stringify(data));
const validEmail = email => typeof email === 'string' && email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
function browserSession(cookie) {
  const token = String(cookie ?? '').split(';').map(item=>item.trim())
    .find(item=>item.startsWith('__Host-marq-session='))?.split('=')[1];
  return /^[a-f0-9]{64}$/.test(token ?? '') ? createHash('sha256').update(token).digest('hex') : null;
}
function decodeBody(req) {
  if (req.method !== 'POST') return null;
  if (!req.headers['content-type']?.startsWith('application/json')) return null;
  const data = typeof req.body === 'string' || Buffer.isBuffer(req.body) ? String(req.body) : JSON.stringify(req.body);
  if (!data || Buffer.byteLength(data) > 2048) return null;
  try {
    const obj = JSON.parse(data);
    return obj && typeof obj === 'object' && !Array.isArray(obj) ? obj : null;
  } catch { return null; }
}

export default async function handler(req,res) {
  const origin = 'https://' + req.headers.host;
  const url = new URL(req.url,origin);
  const explicit = url.pathname.split('/').at(-1);
  const route = routes.has(explicit) ? explicit : url.searchParams.get('route') ?? req.query?.route;
  if (!routes.has(route)) return answer(res,404,{error:'badRequest'});
  if (req.method === 'POST' && (req.headers.origin !== origin || req.headers['sec-fetch-site'] === 'cross-site')) {
    return answer(res,403,{error:'badRequest'});
  }
  const body = decodeBody(req);
  if (req.method === 'POST' && !body) return answer(res,400,{error:'badRequest'});
  try {
    const {DATABASE_URL,SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY} = process.env;
    if (!DATABASE_URL || !SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) return answer(res,503,{error:'unavailable'});
    db ??= openDatabase(DATABASE_URL);
    if (route === 'email-code' && req.method !== 'POST') return answer(res,405,{error:'badRequest'});
    const providerAction = req.method === 'POST' && (route === 'account' || route === 'email-code');
    let verifiedUser = null;
    if (providerAction) {
      if (!validEmail(body.email) || !['register','login'].includes(body.action)) return answer(res,400,{error:'badEmail'});
      const provider = createClient(SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
      const email = body.email.trim().toLowerCase();
      if (route === 'email-code') {
        const {error} = await provider.auth.signInWithOtp({email,options:{shouldCreateUser:body.action === 'register'}});
        if (error?.status === 429) return answer(res,429,{error:'codeWait'});
        if (error?.status >= 500) return answer(res,503,{error:'unavailable'});
        // Avoid revealing whether an email is registered.
        return answer(res,200,{ok:true});
      }
      if (typeof body.code !== 'string' || !/^\d{6}$/.test(body.code)) return answer(res,400,{error:'badCode'});
      if (body.action === 'register' && (typeof body.name !== 'string' || body.name.trim().length < 2 || body.name.trim().length > 60)) {
        return answer(res,400,{error:'badName'});
      }
      const {data,error} = await provider.auth.verifyOtp({email,token:body.code,type:'email'});
      if (error?.status === 429) return answer(res,429,{error:'codeWait'});
      if (error?.status >= 500) return answer(res,503,{error:'unavailable'});
      if (error || !data.user?.id) return answer(res,401,{error:'badCode'});
      verifiedUser = data.user.id;
    }
    const core = makeWorker('',ids,async () => {
      if (verifiedUser) return verifiedUser;
      const hash = browserSession(req.headers.cookie);
      if (!hash) return null;
      const row = await db.prepare('SELECT user_id FROM marq_sessions WHERE token_hash = ? AND expires_at > ?')
        .bind(hash,Math.floor(Date.now()/1000)).first();
      return row?.user_id ?? null;
    });
    const response = await core.fetch(new Request(origin + '/api/' + route,{
      method:req.method,
      headers:{
        'Content-Type':'application/json',
        'Origin':req.headers.origin ?? '',
        'Sec-Fetch-Site':req.headers['sec-fetch-site'] ?? '',
        'Cookie':req.headers.cookie ?? '',
      },
      ...(body ? {body:JSON.stringify({action:body.action,name:body.name,car:body.car,id:body.id,saved:body.saved})} : {}),
    }),{DB:db});
    res.writeHead(response.status,Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  } catch (error) {
    console.error('MARQ Vercel account operation failed:',error.name);
    answer(res,503,{error:'unavailable'});
  }
}
