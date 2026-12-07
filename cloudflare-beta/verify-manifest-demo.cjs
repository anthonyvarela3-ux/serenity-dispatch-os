const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {randomUUID}=require('node:crypto');
const bridge=fs.readFileSync('assets/manifest-demo.js','utf8');
const manifest=fs.readFileSync('assets/manifest-core.js','utf8');
const live='https://autumn-hill-2d59.anthonyvarela3.workers.dev';
const demo='https://serenity-dispatch-test.trustworthybiscuit.chatgpt.site';
const messages=[];
const queue=[];
let allowPopups=false,allowStorage=true;
const demoRef={closed:false,focus(){},postMessage(data,target){
  assert.equal(target,demo);
  messages.push(structuredClone(data));
  queue.push(()=>testing.receive(live,liveRef,data));
}};
const liveRef={postMessage(data,target){
  assert.equal(target,live);
  queue.push(()=>driver.receive(demo,demoRef,data));
}};
function tab(origin,isDemo){
  const callbacks={},nodes={connectManifestDemo:{hidden:true},manifestDemoStatus:{hidden:true}};
  let saved=null;
  const context=vm.createContext({
    document:{documentElement:{dataset:{environment:isDemo?'demo':''}}},
    location:{origin,search:isDemo?'?manifest-link=1':''},
    window:{opener:isDemo?liveRef:null,open(url){
      assert.equal(url,demo+'/?manifest-link=1');
      return allowPopups?demoRef:null;
    },addEventListener(type,fn){callbacks[type]=fn;}},
    crypto:{randomUUID},URLSearchParams,clearTimeout(){},setTimeout(){},
    localStorage:{getItem(){return saved;}},
    $:id=>nodes[id],
    persistFromContext(value){if(allowStorage)saved=value;},
  });
  const run=source=>vm.runInContext(source,context);
  run(`
    const STORE='test';
    const deep=value=>JSON.parse(JSON.stringify(value));
    const seed=()=>({settings:{firstDrive:15},trips:[],shift:{start:null,end:null}});
    let state={...seed(),settings:{firstDrive:24}},selectedTab,rosterFilter,manifestDemoBridge;
    const dispatchFirstName=trip=>(trip.riderName||trip.who).trim().split(/\\s+/,1)[0];
    function persist(){persistFromContext(JSON.stringify(state));}
    function change(label,fn){fn();persist();}
  `);
  run(manifest);
  run(bridge);
  return {context,run,nodes,receive(origin,source,data){callbacks.message({origin,source,data});}};
}
const driver=tab(live,false);
driver.nodes.connectManifestDemo.onclick();
assert.match(driver.nodes.manifestDemoStatus.textContent,/Allow this tab/);
const trip={id:'F-014',riderName:'Taylor Example',who:'Taylor',pickupArea:'Test Library, Bay Shore, NY',
  dropArea:'Test Station, Islip, NY',scheduled:495,scheduledDrop:540,kind:'Outbound',phone:'+15555550123',
  riderReference:'private-roster-key',notes:'Private test notes',actual:{'Arrived at Pickup':490},status:2};
driver.context.day={serviceDate:'2026-12-08',trips:[trip]};
driver.run('manifestDemoBridge(day,"new")');
assert.match(driver.nodes.manifestDemoStatus.textContent,/ready to copy/);
allowPopups=true;
driver.nodes.connectManifestDemo.onclick();
const testing=tab(demo,true);
const drain=()=>{while(queue.length)queue.shift()();};
drain();
assert.match(driver.nodes.manifestDemoStatus.textContent,/Copied 1 run to Test Demo/);
assert.match(testing.nodes.manifestDemoStatus.textContent,/Received 1 run/);
assert.equal(testing.run('state.serviceDate'),'2026-12-08');
assert.equal(testing.run('state.trips[0].who'),'Taylor');
assert.equal(testing.run('state.trips[0].scheduled'),495);
assert.equal(testing.run('state.trips[0].status'),0);
assert.equal(testing.run('state.trips[0].phone'),'');
assert.equal(testing.run('state.settings.firstDrive'),24);
assert.doesNotMatch(JSON.stringify(messages),/15555550123|Private test notes|private-roster-key|Taylor Example|Arrived at Pickup/);
const first=messages.find(message=>message.kind==='schedule');
testing.run("state.trips[0].status=2;state.trips[0].actual={'Arrived at Pickup':500};state.shift.start=450");
testing.receive(live,liveRef,first);
drain();
assert.equal(testing.run('state.trips[0].status'),2,'Retrying an acknowledged copy cannot reset test progress');
testing.receive('https://unrelated.example',liveRef,{...first,id:randomUUID()});
testing.receive(live,{}, {...first,id:randomUUID()});
assert.equal(testing.run('state.liveDemoReceipt'),first.id,'Both the origin and the paired tab must match');
driver.context.day={...driver.context.day,trips:[{...trip,scheduled:520},{...trip,id:'F-015',riderName:'Avery Demo',scheduled:600}]};
driver.run('manifestDemoBridge(day,"merge")');
drain();
assert.equal(testing.run('state.trips.length'),2);
assert.equal(testing.run('state.trips[0].actual["Arrived at Pickup"]'),500);
assert.equal(testing.run('state.shift.start'),450);
allowStorage=false;
driver.run('manifestDemoBridge(day,"new")');
drain();
assert.match(driver.nodes.manifestDemoStatus.textContent,/could not save/);
allowStorage=true;
driver.nodes.connectManifestDemo.onclick();
drain();
assert.match(driver.nodes.manifestDemoStatus.textContent,/Copied 2 runs/);
console.log('Manifest handoff passes queued upload, browser pairing, schedule-only copy, source validation, duplicate delivery, merge progress, and storage failure recovery.');
