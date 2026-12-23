const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const {test}=require('node:test');
const tick=()=>new Promise(r=>setImmediate(r));
function harness(){
  const html=fs.readFileSync('assets/index.html','utf8');
  const ids={};
  class Node {
    constructor(){this.value='';this.handlers={};this.hidden=true;this.disabled=false;this.children=[];}
    addEventListener(n,fn){this.handlers[n]=fn;}
    setAttribute(n,v){this[n]=v;}
    removeAttribute(n){delete this[n];}
    focus(){this.focused=true;}
    showModal(){this.open=true;}
    close(){this.open=false;this.handlers.close?.();}
    replaceChildren(){this.children=[];}
    appendChild(node){this.children.push(node);if(this.children.length===1)this.value=node.value;}
    click(){this.handlers.click?.();}
  }
  for(const m of html.matchAll(/id="([^"]+)"/g))ids[m[1]]=new Node();
  ids.dispatchStopMinutes.value='15';
  const trips=[
    {id:'A',who:'Fictional One',status:6,outcome:'Completed',actual:{Finished:540},dropArea:'Fictional Park, Bay Shore, NY',scheduled:500,kind:'Outbound'},
    {id:'B',who:'Fictional Two',status:0,outcome:null,actual:{},pickupArea:'Fictional Library, Brentwood, NY',dropArea:'Fictional Park Two, NY',scheduled:620,kind:'Return'},
  ];
  const plan={A:{drop:540,ready:540},B:{pickup:610,drop:650,connection:{minutes:10}}};
  const state={serviceDate:'2026-12-23',trips,settings:{early:10}};
  const calls=[],spoken=[],warnings=[];
  let clock=540,recognition,timer,timerId=0,options=[{id:'test-place',name:'Fictional CVS',address:'1 Fictional Rd, Brentwood, NY',exactTown:true}],routeMinutes=[8,12],blocked=false;
  class Speech{
    constructor(){recognition=this;}
    start(){this.onstart?.();}
    stop(){this.onend?.();}
    abort(){this.aborted=true;this.onend?.();}
  }
  const context=vm.createContext({
    $:id=>ids[id],state,document:{createElement:()=>new Node(),documentElement:{lang:'en'}},
    window:{SpeechRecognition:Speech,speechSynthesis:{speak:u=>spoken.push(u.text),cancel(){}},SpeechSynthesisUtterance:class{constructor(t){this.text=t;}}},
    setTimeout:fn=>{timer=fn;return ++timerId;},clearTimeout:()=>{timer=null;},
    forecastTime:()=>clock,localServiceDate:()=>state.serviceDate,usesDeviceTime:()=>true,
    project:()=>plan,routeOrder:()=>trips,approachOrigins:()=>new Map([['A',null],['B','A']]),
    isIgnored:t=>!!t.ignoreForPlan,unresolvedPickups:()=>new Map(),pickupLeadMinutes:()=>10,
    runDisplayLabel:t=>'Run '+(trips.indexOf(t)+1),selectedTab:'dispatch',fmt:n=>String(n),currentRide:()=>null,
    URLSearchParams,console,
    routingProvider:{personalStopLocation:()=>({latitude:40.7,longitude:-73.2}),personalStopRequest:async(type,body)=>{
      calls.push([type,structuredClone(body)]);
      if(blocked)throw Error('Routing unavailable');
      return type==='places'?{places:options}:{minutes:routeMinutes.shift()??12,trafficAware:true};
    }}
  });
  vm.runInContext(fs.readFileSync('assets/ask-dispatch.js','utf8'),context);
  const input=ids.dispatchQuestion,output=ids.dispatchAnswer;
  const submit=async q=>{input.value=q;ids.askDispatchForm.handlers.submit({preventDefault(){}});await tick();await tick();};
  ids.openAskDispatch.click();
  return {ids,state,trips,plan,calls,spoken,input,output,submit,get recognition(){return recognition;},
    expire:()=>timer?.(),clock:n=>clock=n,routes:v=>routeMinutes=v,options:v=>options=v,block:()=>blocked=true,
    vm:context};
}
test('Exact CVS question extracts public place and town only; two drives and protected pickup; no manifest mutation',async()=>{
  const h=harness(),before=JSON.stringify(h.state);
  await h.submit('Will I be anywhere near CVS in Brentwood today so I can pick up medication?');
  assert.deepEqual(h.calls[0],['places',{place:'CVS',town:'Brentwood'}]);
  assert.equal(h.calls.length,3);
  assert.match(h.output.textContent,/Possible stop: Fictional CVS/);
  assert.match(h.output.textContent,/leave by 563/);
  assert.match(h.output.textContent,/protected target 610/);
  assert.match(h.output.textContent,/hours and readiness are not verified/);
  assert.equal(JSON.stringify(h.state),before);assert.equal(h.ids.dispatchStopMap.hidden,false);
  assert.equal(h.ids.dispatchStopMap.href.includes('Fictional+Rd'),true);
});
test('Voice empty result, permission denial, timeout and keyboard fallback restore usable controls',()=>{
  const h=harness(),v=h.ids.voiceAskDispatch;
  v.click(); assert.match(h.output.textContent,/Listening/);
  h.recognition.onend(); assert.match(h.output.textContent,/No speech was captured/);assert.match(v.textContent,/Dictate/);
  v.click();h.recognition.onerror({error:'not-allowed'});assert.match(h.output.textContent,/permission was denied/);
  v.click();h.expire();assert.match(h.output.textContent,/timed out/);assert.match(v.textContent,/Dictate/);
  h.ids.keyboardAskDispatch.click();assert.ok(h.input.focused);
});
test('Successful dictation remains reviewable; spoken result and mute',async()=>{
  const h=harness();
  h.ids.voiceAskDispatch.click();h.recognition.onresult({results:[[{transcript:'How many runs remaining?'}]]});
  h.recognition.onend();assert.equal(h.input.value,'How many runs remaining?');
  await h.submit(h.input.value);assert.match(h.output.textContent,/1 of 2 runs remaining/);assert.equal(h.spoken.length,1);
  h.ids.muteAskDispatch.click();await h.submit(h.input.value);assert.equal(h.spoken.length,1);
});
test('Rejects stop when detour overruns buffer; no result map',async()=>{
  const h=harness();h.routes([20,40]);await h.submit('Can I stop at CVS in Brentwood today?');
  assert.match(h.output.textContent,/could not verify/);assert.equal(h.ids.dispatchStopMap.hidden,true);
});
test('Short or conflicted gap avoids billable lookups',async()=>{
  const h=harness();h.trips[1].scheduled=568;await h.submit('Can I visit CVS in Brentwood?');
  assert.match(h.output.textContent,/No usable/);assert.equal(h.calls.length,0);
  h.trips[1].scheduled=620;h.plan.B.orderPending=true;await h.submit('Can I visit CVS in Brentwood?');assert.equal(h.calls.length,0);
});
test('Ambiguous place requires explicit selection; failures do not invent a route',async()=>{
  const h=harness();h.options([{id:'a',name:'Sample A',address:'One'},{id:'b',name:'Sample B',address:'Two'}]);
  await h.submit('Can I stop at CVS in Brentwood?');assert.equal(h.calls.length,1);assert.equal(h.ids.dispatchPlaces.hidden,false);
  h.ids.dispatchPlaceChoice.value='1';h.block();h.ids.checkDispatchPlace.click();await tick();
  assert.match(h.output.textContent,/Routing unavailable/);assert.match(h.output.textContent,/No stop or route change/);
});
test('Ignored next run and unsupported question avoid place requests; normal manifest question retained',async()=>{
  const h=harness();h.trips[1].ignoreForPlan=true;await h.submit('Will I be near CVS in Brentwood today?');assert.equal(h.calls.length,0);
  h.trips[1].ignoreForPlan=false;await h.submit('Will I be near CVS?');assert.match(h.output.textContent,/name and town/);
  await h.submit('How many runs remaining?');assert.match(h.output.textContent,/1 of 2 runs remaining/);
});
test('Worker public-place service is authenticated, budgeted and only sends public search fields',async()=>{
  const {default:worker,RoutingBudget}=await import('./worker.mjs');
  const store=new Map(), budget=new RoutingBudget({storage:{transaction:fn=>fn({
    get:async k=>store.get(k),put:async(k,v)=>store.set(k,structuredClone(v))
  })}});
  const env={GOOGLE_MAPS_API_KEY:'fake-route-key',GOOGLE_PLACES_API_KEY:'fake-place-key',ROUTING_BUDGET:{getByName:()=>budget}};
  const base='https://fictional.invalid',req=(path,body,cookie,origin=base)=>new Request(base+path,{
    method:'POST',headers:{Origin:origin,'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},body:JSON.stringify(body)
  });
  const upstream=[],original=globalThis.fetch;
  const place=(id,locality,status='OPERATIONAL')=>({id,displayName:{text:'Fictional pharmacy'},formattedAddress:'1 Sample Ave, '+locality+', NY, USA',
    postalAddress:{regionCode:'US',administrativeArea:'NY',locality},businessStatus:status});
  globalThis.fetch=async(url,init)=>{upstream.push([url,JSON.parse(init.body)]);
    return new Response(JSON.stringify({places:[place('valid','Brentwood'),place('nearby','Bay Shore'),{...place('wrong','Brentwood'),postalAddress:{regionCode:'US',administrativeArea:'CA',locality:'Brentwood'}},place('closed','Brentwood','CLOSED_PERMANENTLY')]}));};
  try{
    const payload={place:'CVS',town:'Brentwood',reason:'private medical context',passenger:'private test passenger'};
    assert.equal((await worker.fetch(req('/api/dispatch-places',payload),env)).status,401);
    const cookie=(await worker.fetch(req('/api/routing/unlock',{key:env.GOOGLE_MAPS_API_KEY}),env)).headers.get('Set-Cookie').split(';')[0];
    assert.equal((await worker.fetch(req('/api/dispatch-places',payload,cookie,'https://bad.invalid'),env)).status,403);
    assert.equal((await worker.fetch(req('/api/dispatch-places',{...payload,town:'Brentwood; other'},cookie),env)).status,400);
    assert.equal((await worker.fetch(req('/api/dispatch-places',payload,cookie),{...env,GOOGLE_PLACES_API_KEY:''})).status,503);
    assert.equal(upstream.length,0);
    const r=await worker.fetch(req('/api/dispatch-places',payload,cookie),env),result=await r.json();
    assert.equal(r.status,200);assert.equal(result.places.length,2);assert.equal(result.places[0].id,'valid');assert.equal(result.places[0].exactTown,true);assert.equal(result.places[1].id,'nearby');assert.equal(result.places[1].exactTown,false);
    assert.equal(result.usage.used,1);
    assert.deepEqual(upstream,[['https://places.googleapis.com/v1/places:searchText',{textQuery:'CVS near Brentwood, New York, USA',pageSize:5,regionCode:'US'}]]);
  }finally{globalThis.fetch=original;}
});

test('Screenshot wording close to the CVS in Brentwood at any point today',async()=>{
  const h=harness(),before=JSON.stringify(h.state);
  await h.submit('will I be close to the CVS in Brentwood at any point today');
  assert.deepEqual(h.calls[0],['places',{place:'CVS',town:'Brentwood'}]);
  assert.match(h.output.textContent,/Possible stop: Fictional CVS/);
  assert.equal(JSON.stringify(h.state),before);
});

test('Public landmark regression: confirm the Bay Shore postal address before checking a Brentwood errand',async()=>{
  const h=harness(),before=JSON.stringify(h.state);
  h.options([{id:'public-landmark-fixture',name:'CVS Pharmacy',address:'1760 5th Avenue, Bay Shore, NY',locality:'Bay Shore',exactTown:false}]);
  h.trips[0].actual.Finished=600;h.trips[0].dropArea='Brentwood Public Library, 34 Second Ave, Brentwood, NY';
  h.clock(600);h.plan.A.drop=600;h.plan.A.ready=600;
  h.trips[1].scheduled=660;h.trips[1].pickupArea='Bay Shore-Brightwaters Public Library, 1 S Country Rd, Brightwaters, NY';h.plan.B.pickup=650;
  h.routes([4,10]);
  const beforeCheck=JSON.stringify(h.state);
  await h.submit('Will I be near a CVS in Brentwood at any time today?');
  assert.equal(h.calls.length,1);
  assert.match(h.output.textContent,/listed in Bay Shore/);
  assert.equal(h.ids.dispatchPlaces.hidden,false);
  h.ids.checkDispatchPlace.click();await tick();await tick();
  assert.equal(h.calls.length,3);
  assert.match(h.output.textContent,/Arrive around 604; leave by 619/);
  assert.match(h.output.textContent,/next pickup 629; protected target 650/);
  assert.match(h.output.textContent,/16 min spare/);
  assert.equal(JSON.stringify(h.state),beforeCheck);
});
