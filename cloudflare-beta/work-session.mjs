import { workTasks } from './assets/work-tasks.js';

const portal = 'https://serenity-fleet-dispatch.trustworthybiscuit.chatgpt.site';
const browserCookie = '__Host-serenity-work';
const finishedCookie = '__Host-serenity-shift-finished';
const recoveryCookie = '__Host-serenity-activity-recovery';
const day = 86400000;
const receiptAge = 300;
const publicKeyBytes = 'MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEiYzgKBtNgqNVYCCWM7L6EiEs5kS83W7OGikJCCreyyBkA4AFKn1wmUbDHjFG1JYCSjnT6IN/Z2ej0YhGrg1zdA==';
const decode = encoded => Uint8Array.from(atob(encoded.replace(/-/g, '+').replace(/_/g, '/')), character => character.charCodeAt(0));
const activityId = value => typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value);
const activityStatuses = new Set(['available', 'to-pickup', 'at-pickup', 'on-board', 'to-drop-off', 'at-drop-off', 'finished-run', 'vehicle-maintenance', 'break', 'assigned-work', 'unrecorded']);
const recoveredStatuses = new Set(['to-pickup', 'at-pickup', 'on-board', 'to-drop-off', 'at-drop-off']);
const activityJSON = (value, status = 200) => Response.json(value, {
  status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
});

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
  const maxLength = action === 'activity-recover' ? 2048 : 512;
  if (typeof value !== 'string' || value.length > maxLength || !/^[\w-]+\.[\w-]+$/.test(value)) return false;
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

async function driverPage(request, env, shift, ticket) {
  const { origin } = new URL(request.url);
  const asset = await env.ASSETS.fetch(new Request(origin + '/', { method: request.method }));
  const headers = new Headers(asset.headers);
  headers.set('Cache-Control', 'no-store');
  if (request.method === 'HEAD' || !asset.ok) return new Response(asset.body, { status: asset.status, headers });
  let data = shift ? '<meta name="serenity-payroll-shift" content="' + shift.started + ',' + (shift.ended ?? '') + '">' : '';
  if (activityId(ticket?.shift?.id)) data += '<meta name="serenity-work-activity" content="' + ticket.shift.id + '">';
  const recovery = await readTicket(readCookie(request, recoveryCookie), origin, 'activity-recover', receiptAge * 1000);
  if (recovery) data += '<meta name="serenity-work-recovery" content="ready">';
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
      return shift ? driverPage(request, env, shift, ticket) : seeOther('/');
    }
    const ticket = await readTicket(readCookie(request, browserCookie), origin, 'sign-in', day);
    if (path === '/') {
      if (ticket) return seeOther('/api/work-driver');
      if (readCookie(request, recoveryCookie)) return driverPage(request, env, null, null);
      return env.ASSETS.fetch(request);
    }
    return ticket ? driverPage(request, env, shiftFrom(ticket), ticket) : seeOther(portal + '/work/start');
  }
  if (request.method !== 'POST') return new Response(null, { status: 405 });
  if (request.headers.get('Origin') !== portal) return new Response('Open Serenity Home to manage your work session.', { status: 403 });
  if (path === '/api/work-recover') {
    const raw = await request.text();
    if (raw.length > 4096) return activityJSON({ error: 'Request too large' }, 413);
    const form = new URLSearchParams(raw);
    const value = form.get('recovery');
    const recovery = await readTicket(value, origin, 'activity-recover', 120000);
    const signIn = await readTicket(form.get('handoff'), origin, 'sign-in', 120000);
    if (!recovery) return seeOther(portal + '/work/driver');
    const cookies = [sessionCookie(recoveryCookie, value, receiptAge)];
    if (signIn && signIn.owner === recovery.owner) {
      cookies.push(sessionCookie(browserCookie, form.get('handoff'), day / 1000), sessionCookie(finishedCookie, '', 0));
      return seeOther('/api/work-driver', ...cookies);
    }
    // An off-clock handoff must not use a previous account's driver cookie.
    cookies.push(sessionCookie(browserCookie, '', 0), sessionCookie(finishedCookie, '', 0));
    return seeOther('/', ...cookies);
  }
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

export async function serveWorkActivity(request, env, path) {
  if (request.method !== 'POST') return activityJSON({ error: 'Unsupported request' }, 405);
  const origin = new URL(request.url).origin;
  const read = path.endsWith('/read');
  const recover = path.endsWith('/recover');
  if (!read && request.headers.get('Origin') !== origin) return activityJSON({ error: 'Same-origin request required' }, 403);
  if (!request.headers.get('Content-Type')?.startsWith('application/json')) return activityJSON({ error: 'JSON required' }, 415);
  const active = !read && !recover && await readTicket(readCookie(request, browserCookie), origin, 'sign-in', day);
  const ticket = read
    ? await readTicket(request.headers.get('Authorization')?.match(/^Bearer (.+)$/)?.[1], origin, 'activity-read', 60000)
    : recover ? await readTicket(readCookie(request, recoveryCookie), origin, 'activity-recover', receiptAge * 1000)
    : active || await readTicket(readCookie(request, finishedCookie), origin, 'sign-out', receiptAge * 1000);
  if (!ticket || !/^[a-f0-9]{64}$/.test(ticket.owner ?? '')) return activityJSON({ error: 'Activity session required' }, 401);
  if (!env.ROUTING_BUDGET) return activityJSON({ error: 'Work activity unavailable' }, 503);
  try {
    const raw = await request.text();
    if (raw.length > 48000) return activityJSON({ error: 'Request too large' }, 413);
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object') return activityJSON({ error: 'Invalid activity request' }, 400);
    let body;
    if (read) {
      if (!Array.isArray(data.sessions) || data.sessions.length > 1000 || !data.sessions.every(activityId))
        return activityJSON({ error: 'Invalid activity sessions' }, 400);
      body = { sessions: [...new Set(data.sessions)], includeRecovered: data.includeRecovered === true };
    } else if (recover) {
      if (!Array.isArray(ticket.shift) || ticket.shift.length > 12 || !ticket.shift.every(window =>
          Array.isArray(window) && activityId(window[0]) && Number.isSafeInteger(window[1]) &&
          Number.isSafeInteger(window[2]) && window[2] > window[1] && window[2] <= ticket.issued))
        return activityJSON({ error: 'Invalid recovery window' }, 401);
      if (!Array.isArray(data.segments) || data.segments.length > 400 || !data.segments.every(segment =>
          recoveredStatuses.has(segment?.status) && Number.isSafeInteger(segment.start) &&
          Number.isSafeInteger(segment.end) && segment.end > segment.start &&
          segment.end <= Date.now() && segment.end - segment.start <= day))
        return activityJSON({ error: 'Invalid trip timestamps' }, 400);
      body = Object.fromEntries(ticket.shift.map(([id, started, ended]) => [id, data.segments
        .filter(({ start, end }) => end > started && start < ended)
        .map(({ start, end, status }) => ({ start: Math.max(start, started), end: Math.min(end, ended), status }))]));
    } else {
      const shift = shiftFrom(ticket);
      if (!shift || !activityId(ticket.shift.id) || data.session !== ticket.shift.id)
        return activityJSON({ error: 'Activity session required' }, 401);
      if (!Array.isArray(data.events) || !data.events.length || data.events.length > 120)
        return activityJSON({ error: 'Invalid activity events' }, 400);
      const latest = shift.ended ?? Date.now() + 30000;
      if (!data.events.every(event => activityId(event?.id) && activityStatuses.has(event.status) &&
          (event.task === undefined || workTasks.get(event.task)?.status === event.status) &&
          (event.run === undefined || (typeof event.run === 'string' && /^F-\d{3,8}$/.test(event.run) &&
            (recoveredStatuses.has(event.status) || event.status === 'finished-run'))) &&
          Number.isSafeInteger(event.at) && event.at >= shift.started - 30000 && event.at <= latest + 1000))
        return activityJSON({ error: 'Invalid activity timestamp, status, task or run code' }, 400);
      body = { session: ticket.shift.id, events: data.events.map(({ id, at, status, task, run }) =>
        ({ id, at: Math.max(shift.started, Math.min(at, latest)), status, task, run })) };
    }
    return await env.ROUTING_BUDGET.getByName('work-activity:' + ticket.owner).fetch(
      new Request('https://activity.internal/activity/' + (read ? 'read' : recover ? 'recover' : 'write'), {
        method: 'POST', body: JSON.stringify(body),
      }));
  } catch {
    return activityJSON({ error: 'Could not sync work activity' }, 503);
  }
}

export async function storeWorkActivity(request, storage) {
  const data = await request.json();
  const path = new URL(request.url).pathname;
  const shiftKey = id => 'shift:' + id;
  const recoveryKey = id => 'recovered:' + id;
  if (path === '/activity/read') {
    const events = {}, recovered = {};
    for (let i = 0; i < data.sessions.length; i += 100) {
      const ids = data.sessions.slice(i, i + 100);
      const recorded = await storage.get(ids.map(shiftKey));
      for (const [id, rows] of recorded) events[id.slice(6)] = rows.map(({ at, status, task, run }) => ({ at, status, task, run }));
      if (data.includeRecovered) {
        const restored = await storage.get(ids.map(recoveryKey));
        for (const [id, rows] of restored) recovered[id.slice(10)] = rows;
      }
    }
    return activityJSON(data.includeRecovered ? { events, recovered } : events);
  }
  if (path === '/activity/recover') {
    return storage.transaction(async tx => {
      let restored = 0;
      for (const [session, segments] of Object.entries(data)) {
        if (!segments.length) continue;
        const key = recoveryKey(session);
        const saved = await tx.get(key) ?? [];
        const combined = [...saved];
        for (const segment of segments) {
          if (combined.length >= 400) break;
          if (!combined.some(row => row.start < segment.end && segment.start < row.end)) combined.push(segment);
        }
        restored += combined.length;
        if (combined.length !== saved.length) await tx.put(key, combined.sort((a, b) => a.start - b.start));
      }
      return activityJSON({ restored });
    });
  }
  return storage.transaction(async tx => {
    const id = shiftKey(data.session);
    const existing = await tx.get(id) ?? [];
    const events = new Map(existing.map(event => [event.id, event]));
    for (const event of data.events) if (!events.has(event.id)) events.set(event.id, event);
    if (events.size > 1200) return activityJSON({ error: 'Activity limit reached for this shift' }, 409);
    await tx.put(id, [...events.values()].sort((a, b) => a.at - b.at));
    return activityJSON({ saved: true });
  });
}
