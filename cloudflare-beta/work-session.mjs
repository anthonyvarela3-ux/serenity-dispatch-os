const portal = 'https://serenity-fleet-dispatch.trustworthybiscuit.chatgpt.site';
const browserCookie = '__Host-serenity-work';
const finishedCookie = '__Host-serenity-shift-finished';
const day = 86400000;
const receiptAge = 300;
const publicKeyBytes = 'MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEiYzgKBtNgqNVYCCWM7L6EiEs5kS83W7OGikJCCreyyBkA4AFKn1wmUbDHjFG1JYCSjnT6IN/Z2ej0YhGrg1zdA==';
const decode = encoded => Uint8Array.from(atob(encoded.replace(/-/g, '+').replace(/_/g, '/')), character => character.charCodeAt(0));

function seeOther(url, ...cookies) {
  const headers = new Headers({ Location: url, 'Cache-Control': 'no-store' });
  for (const cookie of cookies) headers.append('Set-Cookie', cookie);
  return new Response(null, { status: 303, headers });
}

function sessionCookie(name, value, age) {
  return name + '=' + value + '; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=' + age;
}

function readCookie(request, name) {
  return request.headers.get('Cookie')?.split(';').map(field => field.trim())
    .find(field => field.startsWith(name + '='))?.slice(name.length + 1);
}

async function readTicket(value, origin, action, windowMs) {
  if (typeof value !== 'string' || value.length > 512 || !/^[\w-]+\.[\w-]+$/.test(value)) return false;
  try {
    const [encoded, signature] = value.split('.');
    const payload = decode(encoded);
    const ticket = JSON.parse(new TextDecoder().decode(payload));
    const age = Date.now() - ticket.issued;
    if (ticket.audience !== origin || ticket.action !== action || !Number.isSafeInteger(ticket.issued) ||
        age < -30000 || age > windowMs) return false;
    const publicKey = await crypto.subtle.importKey('spki', decode(publicKeyBytes),
      { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    const valid = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, publicKey, decode(signature), payload);
    return valid ? ticket : null;
  } catch { return false; }
}

function shiftFrom(ticket) {
  const shift = ticket?.shift;
  if (!Number.isSafeInteger(shift?.started) || shift.started < 0 || shift.started > ticket.issued) return null;
  if (ticket.action === 'sign-in') return shift.ended === null ? { started: shift.started, ended: null } : null;
  if (!Number.isSafeInteger(shift.ended) || shift.ended < shift.started || shift.ended > ticket.issued) return null;
  return { started: shift.started, ended: shift.ended };
}

async function driverPage(request, env, shift) {
  const { origin } = new URL(request.url);
  const asset = await env.ASSETS.fetch(new Request(origin + '/', { method: request.method }));
  const headers = new Headers(asset.headers);
  headers.set('Cache-Control', 'no-store');
  if (!shift || request.method === 'HEAD' || !asset.ok) return new Response(asset.body, { status: asset.status, headers });
  const data = '<meta name="serenity-payroll-shift" content="' + shift.started + ',' + (shift.ended ?? '') + '">';
  const body = (await asset.text()).replace('</head>', data + '</head>');
  headers.delete('Content-Length');
  headers.delete('Content-Encoding');
  headers.delete('ETag');
  return new Response(body, { status: asset.status, headers });
}

export async function serveWorkSession(request, env, path) {
  const { origin } = new URL(request.url);
  if (path === '/' || path === '/api/work-driver' || path === '/api/work-ended') {
    if (!['GET', 'HEAD'].includes(request.method)) return new Response(null, { status: 405 });
    if (path === '/api/work-ended') {
      const ticket = await readTicket(readCookie(request, finishedCookie), origin, 'sign-out', receiptAge * 1000);
      const shift = shiftFrom(ticket);
      return shift ? driverPage(request, env, shift) : seeOther('/');
    }
    const ticket = await readTicket(readCookie(request, browserCookie), origin, 'sign-in', day);
    if (path === '/') return ticket ? seeOther('/api/work-driver') : env.ASSETS.fetch(request);
    return ticket ? driverPage(request, env, shiftFrom(ticket)) : seeOther(portal + '/work/start');
  }
  if (request.method !== 'POST') return new Response(null, { status: 405 });
  if (request.headers.get('Origin') !== portal) return new Response('Open Serenity Home to manage your work session.', { status: 403 });
  const action = path === '/api/work-login' ? 'sign-in' : 'sign-out';
  let value;
  try {
    const text = await request.text();
    if (text.length <= 1024) value = new URLSearchParams(text).get('handoff');
  } catch {}
  const ticket = await readTicket(value, origin, action, 120000);
  if (!ticket) return seeOther(portal + (action === 'sign-in' ? '/work/start' : '/work/end'));
  if (action === 'sign-in') return seeOther('/api/work-driver',
    sessionCookie(browserCookie, value, day / 1000), sessionCookie(finishedCookie, '', 0));
  const shift = shiftFrom(ticket);
  return seeOther(shift ? '/api/work-ended' : portal + '/work/signed-out',
    sessionCookie(browserCookie, '', 0), sessionCookie(finishedCookie, shift ? value : '', shift ? receiptAge : 0));
}
