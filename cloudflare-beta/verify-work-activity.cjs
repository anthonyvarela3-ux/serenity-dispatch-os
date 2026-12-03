const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const origin = 'https://autumn-hill-2d59.anthonyvarela3.workers.dev';
const session = '065aa6e2-10f1-495b-9b5d-e6829c322111';
const owner = 'a'.repeat(64);

test('activity is isolated by signed owner and session, with idempotent writes and a closed-shift receipt', async () => {
  const keys = await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'}, true, ['sign','verify']);
  const publicKey = Buffer.from(await crypto.subtle.exportKey('spki', keys.publicKey)).toString('base64');
  const source = fs.readFileSync('work-session.mjs','utf8');
  const fixture = source.replace(/const publicKeyBytes = '[^']+';/, "const publicKeyBytes = '" + publicKey + "';");
  const {serveWorkActivity,storeWorkActivity} = await import('data:text/javascript;base64,' + Buffer.from(fixture).toString('base64'));
  const stored = new Map();
  const dbByOwner = {
    getByName(name) {
      if (!stored.has(name)) stored.set(name,new Map());
      const rows = stored.get(name);
      const db = {
        get: async key => Array.isArray(key) ? new Map(key.filter(id => rows.has(id)).map(id => [id, rows.get(id)])) : rows.get(key),
        put: async (key,body) => rows.set(key,body),
      };
      return {fetch: req => storeWorkActivity(req,{...db,transaction: fn => fn(db)})};
    },
  };
  const now = Date.now(), shift = {id:session,started:now - 60000,ended:null};
  async function signed(action, forOwner=owner, forShift=shift) {
    const payload = Buffer.from(JSON.stringify({audience:origin,action,issued:now,shift:forShift,owner:forOwner}));
    const signature = await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},keys.privateKey,payload);
    return payload.toString('base64url') + '.' + Buffer.from(signature).toString('base64url');
  }
  const post = (path, data, headers={}) => serveWorkActivity(new Request(origin+path,{
    method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(data),
  }),{ROUTING_BUDGET:dbByOwner},path);
  const read = async (forOwner=owner) => post('/api/work-activity/read',{sessions:[session]},{
    Authorization:'Bearer '+await signed('activity-read',forOwner,null),
  });
  const event = {id:'385aa6e2-10f1-495b-9b5d-e6829c322111',at:now-30000,status:'break',rider:'must not be stored'};
  const payload = {session,events:[event]};
  const cookie = '__Host-serenity-work='+await signed('sign-in');
  assert.ok(cookie.length < 512, 'Sign-in remains compatible with the work handoff');
  assert.equal((await post('/api/work-activity',payload,{Origin:origin})).status,401);
  assert.equal((await post('/api/work-activity',payload,{Origin:'https://unrelated.invalid',Cookie:cookie})).status,403);
  assert.equal((await post('/api/work-activity',{...payload,session:crypto.randomUUID()},{Origin:origin,Cookie:cookie})).status,401);
  assert.equal((await post('/api/work-activity',payload,{Origin:origin,Cookie:cookie})).status,200);
  assert.equal((await post('/api/work-activity',payload,{Origin:origin,Cookie:cookie})).status,200);
  assert.deepEqual(await (await read()).json(),{[session]:[{at:event.at,status:'break'}]});
  assert.deepEqual(await (await read('b'.repeat(64))).json(),{});
  assert.equal((await post('/api/work-activity/read',{sessions:[session]},{Authorization:'Bearer '+await signed('sign-in')})).status,401);
  const ended = {...shift,ended:now-1000};
  const finishCookie = '__Host-serenity-shift-finished='+await signed('sign-out',owner,ended);
  const finishEvent = {id:crypto.randomUUID(),at:now-5000,status:'available'};
  assert.equal((await post('/api/work-activity',{session,events:[finishEvent]},{Origin:origin,Cookie:finishCookie})).status,200);
  const invalid = {id:crypto.randomUUID(),at:now+60000,status:'available'};
  assert.equal((await post('/api/work-activity',{session,events:[invalid]},{Origin:origin,Cookie:finishCookie})).status,400);
  assert.equal(JSON.stringify([...stored.get('work-activity:'+owner).values()]).includes('rider'),false);
});

test('the driver records live statuses through the shift and queues them without manifest fields', async () => {
  const calls = [], records = new Map();
  const node = () => ({hidden:true,value:'',textContent:'',addEventListener(type,fn){this[type]=fn;}});
  const ui = {workActivityControl:node(),workActivityStatus:node(),workActivitySync:node()};
  const context = vm.createContext({
    workClockRunning:true,workClockFinished:false,STORE:'test',
    document:{querySelector:()=>({content:session}),addEventListener(){}},
    window:{addEventListener(){}},$:id=>ui[id],
    localStorage:{getItem:k=>records.get(k),setItem:(k,v)=>records.set(k,v)},
    crypto,Date,clearTimeout,setTimeout,workActivityController:null,
    state:{trips:[]},useRealTime:true,
    usesDeviceTime:()=>context.useRealTime,previewingServiceDay:()=>false,
    currentRide:()=>context.state.trips.find(t=>t.status>=3&&t.status<6&&!t.outcome),
    payrollShift:{started:Date.now()-60000},
    fetch:async (url,options) => {
      assert.equal(url,'/api/work-activity');
      calls.push(JSON.parse(options.body));
      return new Response('{"saved":true}');
    },
  });
  const drain = () => new Promise(resolve => setImmediate(resolve));
  vm.runInContext(fs.readFileSync('assets/work-activity.js','utf8'),context);
  await drain();
  ui.workActivityStatus.value='break'; ui.workActivityStatus.change();
  await drain();
  ui.workActivityStatus.value='assigned-work'; ui.workActivityStatus.change();
  await drain();
  context.state.trips.push({status:1,who:'private',pickupArea:'private'});
  for (let stage=1;stage<=6;stage++) {
    context.state.trips[0].status=stage;
    context.workActivityController.capture();
    await drain();
  }
  context.useRealTime=false;
  context.workActivityController.capture();
  await drain();
  assert.deepEqual(calls.flatMap(call=>call.events.map(event=>event.status)),
    ['available','break','assigned-work','to-pickup','at-pickup','on-board','to-drop-off','at-drop-off','available','unrecorded']);
  assert.ok(calls.every(call=>call.session===session && call.events.every(event=>Object.keys(event).sort().join(',')==='at,id,status')));
  assert.equal(JSON.stringify(calls).includes('private'),false);
});
