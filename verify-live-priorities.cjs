const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),{test}=require('node:test');
const html=fs.readFileSync('assets/index.html','utf8');
const scripts=Array.from(html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi),m=>m[1]);
for(const script of scripts)if(script.trim())new vm.Script(script);
const ask=scripts.find(s=>s.includes('function driverPriorities()'));
assert.ok(ask);
function harness({date='2026-12-23',status=0,conflict=false,clock=570,pickup=640,scheduled=600,phone=''}={}){
 const nodes={};
 function node(id){return nodes[id]??=( {value:'',textContent:'',events:{},addEventListener(n,fn){this.events[n]=fn},showModal(){},close(){},focus(){}} );}
 const trips=[{id:'F-001',who:'Sample A',pickupArea:'Public library, Bay Shore, NY',dropArea:'Public park, Brentwood, NY',kind:'Outbound',scheduled,status,actual:{},phone}];
 const state={serviceDate:date,trips,settings:{early:10},shift:{start:null,end:null}};
 const plan={'F-001':{pickup,drop:670,pickupRough:true,connection:{minutes:15,rough:true},conflict}};
 const context=vm.createContext({$:node,state,window:{},document:{documentElement:{lang:'en'}},usesDeviceTime:()=>true,
 localServiceDate:()=> '2026-12-23',forecastTime:()=>clock,routeOrder:()=>trips,project:()=>plan,
 unresolvedPickups:()=>conflict?new Map([[scheduled,trips]]):new Map(),pickupLeadMinutes:()=>10,
 messagePhone:x=>x||null,selectedTab:'overview',fmt:n=>String(n),currentRide:()=>null,availableGap:()=>null,
 duration:n=>String(n),revenue:()=>({hours:null}),console});
 vm.runInContext(ask,context);
 const before=JSON.stringify(state);
 return {state,ask(q){node('dispatchQuestion').value=q;node('askDispatchForm').events.submit({preventDefault(){}});assert.equal(JSON.stringify(state),before);return node('dispatchAnswer').textContent}};
}
test('Live priorities focus on late pickup, protected leave-by and missing number',()=>{const h=harness();const a=h.ask('What needs my attention?');assert.match(a,/Run 1: projected 40 minutes late/);assert.match(a,/Aim to leave by 575/);assert.match(a,/no usable number/);assert.match(a,/No changes made/);});
test('Conflicted plan withholds leave-by',()=>{const a=harness({conflict:true}).ask('What should I do next?');assert.match(a,/Confirm run order with dispatch/);assert.match(a,/no leave-by recommendation/);assert.doesNotMatch(a,/Aim to leave/);});
test('Active approach never recommends detour',()=>{const a=harness({status:1}).ask('What needs attention?');assert.match(a,/already en route/);assert.match(a,/do not plan a detour/);assert.doesNotMatch(a,/Aim to leave/);});
test('Past manifest blocks live advice',()=>assert.match(harness({date:'2026-12-14'}).ask('What needs my attention?'),/not today/));
test('Outside-service questions truthfully withhold unverified lookup',()=>assert.match(harness().ask('Will I pass by a Washville car wash on my breaks today?'),/not connected yet/));
test('Original manifest query remains working',()=>assert.match(harness().ask('How many runs remaining?'),/1 of 1 runs remaining/));
