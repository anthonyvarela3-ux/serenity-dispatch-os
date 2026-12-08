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
  const added = ['vehicle-maintenance','finished-run'].map((status,index) =>
    ({id:crypto.randomUUID(),at:now-20000+index,status}));
  assert.equal((await post('/api/work-activity',{session,events:added},{Origin:origin,Cookie:cookie})).status,200);
  assert.deepEqual(await (await read()).json(),{[session]:[event,...added].map(({at,status})=>({at,status}))});
  assert.deepEqual(await (await read('b'.repeat(64))).json(),{});
  assert.equal((await post('/api/work-activity/read',{sessions:[session]},{Authorization:'Bearer '+await signed('sign-in')})).status,401);
  const ended = {...shift,ended:now-1000};
  const finishCookie = '__Host-serenity-shift-finished='+await signed('sign-out',owner,ended);
  const finishEvent = {id:crypto.randomUUID(),at:now-5000,status:'available'};
  assert.equal((await post('/api/work-activity',{session,events:[finishEvent]},{Origin:origin,Cookie:finishCookie})).status,200);
  const invalid = {id:crypto.randomUUID(),at:now+60000,status:'available'};
  assert.equal((await post('/api/work-activity',{session,events:[invalid]},{Origin:origin,Cookie:finishCookie})).status,400);
  const recover = '/api/work-activity/recover';
  const recoveryCookie = '__Host-serenity-activity-recovery='+await signed('activity-recover',owner,[[session,shift.started,ended.ended]]);
  const history = {segments:[{start:now-90000,end:now-40000,status:'at-pickup',rider:'must not be stored'}]};
  assert.equal((await post(recover,history,{Origin:origin,Cookie:cookie})).status,401);
  assert.equal((await post(recover,history,{Origin:origin,Cookie:recoveryCookie})).status,200);
  assert.equal((await post(recover,history,{Origin:origin,Cookie:recoveryCookie})).status,200);
  const withHistory = async (forOwner=owner) => post('/api/work-activity/read',{sessions:[session],includeRecovered:true},{
    Authorization:'Bearer '+await signed('activity-read',forOwner,null),
  });
  assert.deepEqual((await (await withHistory()).json()).recovered,
    {[session]:[{start:shift.started,end:now-40000,status:'at-pickup'}]});
  assert.deepEqual(await (await withHistory('b'.repeat(64))).json(),{events:{},recovered:{}});
  assert.equal(JSON.stringify([...stored.get('work-activity:'+owner).values()]).includes('rider'),false);
});

test('the driver records live statuses through the shift and queues them without manifest fields', async () => {
  const calls = [], records = new Map();
  const node = () => ({hidden:true,value:'',textContent:'',addEventListener(type,fn){this[type]=fn;}});
  const ui = {workActivityControl:node(),workActivityStatus:node(),workActivitySync:node(),vehicleMaintenanceStatus:node()};
  const context = vm.createContext({
    workClockRunning:true,workClockFinished:false,STORE:'test',
    document:{querySelector:()=>({content:session}),addEventListener(){}},
    window:{addEventListener(){}},$:id=>ui[id],
    localStorage:{getItem:k=>records.get(k),setItem:(k,v)=>records.set(k,v)},
    crypto,Date,clearTimeout,setTimeout,workActivityController:null,
    state:{trips:[]},useRealTime:true,
    localServiceDate:()=> '2026-12-03',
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
  ui.vehicleMaintenanceStatus.click();
  await drain();
  assert.equal(ui.vehicleMaintenanceStatus.textContent,'End Vehicle Maintenance');
  assert.equal(ui.workActivityStatus.value,'vehicle-maintenance');
  vm.runInContext(fs.readFileSync('assets/work-activity.js','utf8'),context);
  assert.equal(ui.workActivityStatus.value,'vehicle-maintenance','Maintenance survives a reload');
  ui.vehicleMaintenanceStatus.click();
  await drain();
  assert.equal(ui.workActivityStatus.value,'available');
  context.state.trips.push({status:1,who:'private',pickupArea:'private'});
  for (let stage=1;stage<=6;stage++) {
    context.state.trips[0].status=stage;
    if (stage===6) context.workActivityController.finishRun();
    context.workActivityController.capture();
    assert.equal(ui.vehicleMaintenanceStatus.hidden,stage<6);
    await drain();
  }
  context.useRealTime=false;
  context.workActivityController.finishRun();
  context.workActivityController.capture();
  await drain();
  assert.deepEqual(calls.flatMap(call=>call.events.map(event=>event.status)),
    ['available','break','assigned-work','vehicle-maintenance','available','to-pickup','at-pickup','on-board','to-drop-off','at-drop-off','finished-run','available','unrecorded']);
  assert.ok(calls.every(call=>call.session===session && call.events.every(event=>Object.keys(event).sort().join(',')==='at,id,status')));
  assert.equal(JSON.stringify(calls).includes('private'),false);
});

test('the browser recovers only saved, bounded stages from the current manifest and its backup', async () => {
  const calls = [], now = Date.parse('2026-12-03T15:00:00-05:00');
  const localDate = new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'});
  const trip = (actual,outcome) => ({who:'private',pickupArea:'private',actual,outcome});
  const state = {serviceDate:'2026-12-03',trips:[
    trip({'En Route to Pickup':480,'Arrived at Pickup':495,'On Board':505,'En Route to Drop-Off':510,'Arrived at Drop-Off':535,Finished:540}),
    trip({'En Route to Pickup':630,'Arrived at Pickup':640,'No Show':650}, 'No Show'),
    trip({'On Board':710,'Arrived at Drop-Off':730}), // A skipped stage cannot establish either duration.
  ]};
  const backup = {serviceDate:'2026-12-02',trips:[trip({'Arrived at Pickup':550,'On Board':570})]};
  const message = {};
  const context = vm.createContext({
    document:{querySelector:()=>({content:'ready'})},$:()=>message,state,STORE:'test',
    localStorage:{getItem:()=>JSON.stringify({data:backup})},localServiceDate:(at=now)=>localDate.format(at),
    toM:time=>time.split(':').map(Number).reduce((hours,minutes)=>hours*60+minutes),
    Date:class extends Date { static now() { return now; } },
    fetch:async (route,options)=>{
      assert.equal(route,'/api/work-activity/recover');
      calls.push(JSON.parse(options.body));
      return Response.json({restored:8});
    },
  });
  vm.runInContext(fs.readFileSync('assets/work-activity-recovery.js','utf8'),context);
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(calls[0].segments.map(({start,end,status})=>[localDate.format(start),status,(end-start)/60000]),[
    ['2026-12-02','at-pickup',20],['2026-12-03','to-pickup',15],['2026-12-03','at-pickup',10],
    ['2026-12-03','on-board',5],['2026-12-03','to-drop-off',25],['2026-12-03','at-drop-off',5],
    ['2026-12-03','to-pickup',10],['2026-12-03','at-pickup',10],
  ]);
  assert.ok(calls[0].segments.every(segment=>Object.keys(segment).sort().join(',')==='end,start,status'));
  assert.equal(JSON.stringify(calls).includes('private'),false);
  assert.match(message.textContent,/available in Payroll/);
});
