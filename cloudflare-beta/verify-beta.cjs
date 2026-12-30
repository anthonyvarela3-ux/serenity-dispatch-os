const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const html = fs.readFileSync('assets/index.html','utf8');
assert.match(html, /<button id="findGas"[^>]*>Find Gas<\/button>/);
assert.match(html, /<dialog id="gasDialog"/);
assert.match(html, /src="\/find-gas\.js\?v=price-preserve-3"/);
assert.doesNotMatch(html, /id="findGas"[^>]*href=/);
const [markup, script] = html.split('<script>');
// Completed records remain legible at a glance in day, dusk and night themes.
const closedBase=markup.match(/\.trip\.done \{([^{}]*--closed-run-bg[^{}]*)\}/)?.[1];
const closedLight=markup.match(/:root\[data-theme="day"\] \.trip\.done, :root\[data-theme="dusk"\] \.trip\.done \{([^{}]*)\}/)?.[1];
assert.ok(closedBase && closedLight);
assert.match(closedBase,/color:\s*var\(--text\)/);
assert.match(markup,/\.trip\.done>\*\{opacity:1!important\}/);
assert.doesNotMatch(markup,/\.trip\.done[^{}]*\{[^{}]*opacity:\.48/);
const luminance=hex=>{
  const channels=hex.match(/[0-9a-f]{2}/gi).map(x=>parseInt(x,16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);
  return channels[0]*.2126+channels[1]*.7152+channels[2]*.0722;
};
for(const palette of [closedBase,closedLight]){
  const col=key=>palette.match(new RegExp('--'+key+':\\s*#([0-9a-f]{6})','i'))[1];
  for(const bg of ['closed-run-bg','surface','inset'])for(const fg of ['text','muted']){
    const values=[luminance(col(bg)),luminance(col(fg))].sort((a,b)=>b-a);
    assert.ok((values[0]+.05)/(values[1]+.05)>=4.5,'Completed run contrast: '+bg+' / '+fg);
  }
}

// Payroll entry is a one-tap cockpit control, not hidden inside Tools.
assert.equal((markup.match(/id="shift"/g)||[]).length,1);
const toolsStart=markup.indexOf('id="driverToolsPanel"');
const cockpitStart=markup.indexOf('<div class="compact-status-row">',toolsStart);
const shiftAction=markup.indexOf('id="shift"');
assert.ok(shiftAction>cockpitStart && shiftAction<markup.indexOf('</nav>',cockpitStart));
assert.doesNotMatch(markup.slice(toolsStart,cockpitStart),/id="shift"/);
assert.match(markup, /<button[^>]+id="shift"[^>]*>Start Shift<\/button>/);

const ids = {};
class Element {
  constructor(id){this.id=id; this.value=''; this.dataset={}; this.style={}; this.attributes={}; this.classList={toggle(){}};}
  addEventListener(event, fn){this[event]??=fn;}
  setAttribute(name,value){this.attributes[name]=value;}
  removeAttribute(name){delete this.attributes[name];}
  querySelector(){return new Element();}
  querySelectorAll(){return [];}
  focus(){}
  set innerHTML(value){
    this.html=value;
    if(this.id==='customerMain'){
      for(const id of ['openNextRun','customerAdvance','customerBack'])delete ids[id];
    }
    for(const m of value.matchAll(/id="([^"]+)"/g))ids[m[1]]=new Element(m[1]);
  }
  get innerHTML(){return this.html;}
}
for(const m of markup.matchAll(/id="([^"]+)"/g))ids[m[1]]=new Element(m[1]);
const saved = {serenity2_cloudflare_demo003_safe_v1_text_size:'115'};
ids.modalRoot.hidden=true;
let onInterval;
const documentEvents = {};
const context = vm.createContext({
  console, location:{hash:'#customer'}, confirm:()=>true, prompt:()=>'07:00', setTimeout(){}, clearTimeout(){}, setInterval(fn,delay){assert.equal(delay,15000);onInterval=fn;},
  document:{documentElement:new Element("html"),getElementById:id=>ids[id]??null,querySelectorAll:()=>[],addEventListener:(type,fn)=>{documentEvents[type]=fn;},createElement:()=>new Element(),body:{appendChild(){}}},
  localStorage:{getItem:k=>saved[k]??null,setItem:(k,v)=>saved[k]=v},
});
const run = s=>vm.runInContext(s,context);
run(fs.readFileSync('assets/driving-outlook-data.js','utf8'));
context.ManifestImport=require('./assets/manifest-core.js');
run(script.split('</script>')[0]);
const check=(s,result)=>assert.equal(run(s),result);
{
  const before=run('JSON.stringify(state)');
  run("state.trips[0].riderName='TAYLOR EXAMPLE Pending';state.trips[0].status=2;state.trips[0].actual={'Arrived at Pickup':497};state.trips[0].phone='+15555550123';state=loadRouteScenario(state);render()");
  assert.match(ids.customerMain.innerHTML,/<strong class="rider-big-name">TAYLOR EXAMPLE<\/strong>/);
  assert.match(ids.customerMain.innerHTML,/Arrived at Pickup/);
  check('state.trips[0].status',2);
  check("state.trips[0].actual['Arrived at Pickup']",497);
  check('state.trips[0].phone','+15555550123');
  context.nameTestBefore=before;
  run("state=JSON.parse(nameTestBefore);render()");
}

check('selectedTab','customer');
run("selectedTab='dispatch';render()");
check('usesDeviceTime()',true);
assert.match(ids.modeBadge.textContent,/DEVICE TIME · AUTO/);
assert.equal(ids.dispatchDateMissing.hidden,false);
assert.equal(ids.dispatchServiceDate.hidden,true);
run("function simulationDay(){return Object.assign(seed(),{clockMode:'simulation'})} state=simulationDay();render()");

const beforeOutlook=run('state');
run(`state={serviceDate:'2026-12-05',trips:[
  {pickupTown:'Islip',dropTown:'Hicksville'},
  {pickupTown:'Bay Shore',dropTown:'Brentwood',outcome:'Canceled in Advance'}
]};renderDrivingOutlook()`);
assert.match(ids.drivingOutlook.innerHTML,/Islip · Hicksville[\s\S]*Heavier traffic possible/);
assert.match(ids.drivingOutlook.innerHTML,/Santa parade[\s\S]*parade at 5 PM[\s\S]*Main Street/);
assert.match(ids.drivingOutlookDetails.innerHTML,/Santa parade[\s\S]*Main Street/);
assert.doesNotMatch(ids.drivingOutlookDetails.innerHTML,/Bay Shore|Brentwood/);
run(`state.trips.push({pickupTown:'Wyandanch',dropTown:'Bay Shore'});renderDrivingOutlook()`);
assert.match(ids.drivingOutlookDetails.innerHTML,/Calendars not verified[\s\S]*Wyandanch/);
assert.match(ids.drivingOutlookDetails.innerHTML,/Holiday Spectacular/);
run(`state={serviceDate:'2026-12-21',trips:[{pickupTown:'Central Islip',dropTown:'Brentwood'}]};renderDrivingOutlook()`);
assert.match(ids.drivingOutlook.innerHTML,/School holiday[\s\S]*Lighter traffic possible[\s\S]*Fewer school buses/);
assert.match(ids.drivingOutlookDetails.innerHTML,/Central Islip[\s\S]*Dec 21–Jan 1/);
assert.match(ids.drivingOutlookDetails.innerHTML,/Brentwood[\s\S]*Dec 24–Jan 1/);
run(`state.serviceDate='2026-12-25';renderDrivingOutlook()`);
assert.match(ids.drivingOutlook.innerHTML,/Traffic may vary/);
assert.match(ids.drivingOutlookDetails.innerHTML,/Federal holiday[\s\S]*Christmas Day[\s\S]*major roads busier/);
run(`state={serviceDate:'2026-12-09',trips:[{pickupTown:'Brentwood',dropTown:'Bay Shore'}]};renderDrivingOutlook()`);
assert.match(ids.drivingOutlook.innerHTML,/early dismissal[\s\S]*Heavier traffic possible[\s\S]*early release/i);
run(`state={serviceDate:'2026-12-03',trips:[{pickupTown:'Brentwood',dropTown:'Islip'}]};renderDrivingOutlook()`);
assert.match(ids.drivingOutlook.innerHTML,/No scheduled traffic interruptions/);
run(`state.trips=[{pickupTown:'<unverified>',dropTown:'Wyandanch'}];renderDrivingOutlook()`);
assert.match(ids.drivingOutlook.innerHTML,/No changes in checked calendars[\s\S]*No district calendars verified/);
assert.match(ids.drivingOutlookDetails.innerHTML,/District match unavailable[\s\S]*&lt;unverified&gt;/);
assert.doesNotMatch(ids.drivingOutlookDetails.innerHTML,/<unverified>/);
check("drivingTownIndex.get('bayport').ids.includes('3604110')",true);
check("drivingTownIndex.get('smithtown').ids.includes('3627060')",true);
context.originalOutlookState=beforeOutlook;
run('state=originalOutlookState;render()');
console.log('Driving Outlook matches stop towns across Nassau and Suffolk, scopes local events, separates school and federal holidays, and refreshes coverage after changes to the manifest.');

const tap=id=>{const e=ids[id]; (e.click??e.onclick)();};
// Starting, ending, and reopening by the visible control use existing shift logic.
{
  run("state=simulationDay();state.shift={start:null,end:null};state.clock=420;render()");
  assert.equal(ids.shift.textContent,'Start Shift');
  assert.equal(ids.compactShiftStatus.textContent,'Shift off');
  ids.shift.onclick();
  check('state.shift.start',420);
  assert.match(ids.shift.textContent,/^End Shift/);
  assert.equal(ids.compactShiftStatus.textContent,'Shift on');
  run("state.clock=480;render()");
  ids.shift.onclick();
  check('state.shift.end',480);
  assert.match(ids.shift.textContent,/^Reopen Shift/);
  ids.shift.onclick();
  check('state.shift.end',null);
  assert.match(ids.shift.textContent,/^End Shift/);
  run("state=simulationDay();render()");
}

{
  let checkpoints=0;
  context.checkpointTest=()=>checkpoints++;
  run('contactRoster={checkpoint:checkpointTest,resolve:()=>({}),updateContactControls(){}};');
  ids.updateEtas.click();
  assert.equal(checkpoints,1,'Update ETAs saves roster entries independently of traffic');
  ids.endOfDayReport.onclick();
  assert.equal(checkpoints,2,'Opening the end-of-day report saves roster entries');
  run('contactRoster=null;closeModal();');
}
{
  const draft='um, okay so use the the side ramp at 17B Main St. at 8:15 AM and do not ring the front bell for the morning pickup after that call the office if you cannot get in.';
  const formatted='Use the side ramp at 17B Main St. at 8:15 AM and do not ring the front bell for the morning pickup\nAfter that call the office if you cannot get in.';
  // The draft stays private, editable, and unsaved until Save Notes is pressed.
  run(`state=simulationDay();state.selected='F-001';state.trips[0].notes='Existing note';selectedTab='customer';render()`);
  ids.notes.value=draft;
  tap('cleanNoteDraft');
  assert.equal(ids.notes.value,formatted);
  check('selected().notes','Existing note');
  assert.equal(ids.restoreNoteDraft.hidden,false);
  tap('cleanNoteDraft');
  tap('restoreNoteDraft');
  assert.equal(ids.notes.value,draft);
  tap('cleanNoteDraft');
  ids.notes.value+='\nWait at door 4.';
  ids.notes.input();
  assert.equal(ids.restoreNoteDraft.hidden,true);
  tap('saveNotes');
  check('selected().notes',formatted+'\nWait at door 4.');
  check(`cleanDictatedNote('If you know the code, use it. Otherwise do not enter.\\nCall 631-555-0109 at 8:15 a.m.')`,
    'If you know the code, use it. Otherwise do not enter.\nCall 631-555-0109 at 8:15 a.m.');
  ids.notes.value='um, uh';
  tap('cleanNoteDraft');
  assert.equal(ids.notes.value,'um, uh');
  run(`state=simulationDay();selectedTab='dispatch';render()`);
}
// Fictional notes exercise the run-row shortcut and explicit acknowledgement.
{
  const originalQuery=context.document.querySelectorAll;
  const button=new Element('testReviewRunNotes');
  button.dataset.reviewRunNotes='F-002';
  context.document.querySelectorAll=selector=>selector==='[data-review-run-notes]'?[button]:[];
  run(`state=simulationDay();selectedTab='dispatch';state.selected='F-001';
    state.trips[0].notes='   ';state.trips[1].notes='Use the ramp';
    contactRoster={resolve:trip=>({notes:trip?.id==='F-002'?'Check in at the front desk':'',linked:!!trip}),
      updateContactControls(){}};render()`);
  assert.doesNotMatch(ids.roster.innerHTML,/data-review-run-notes="F-001"|front desk|Use the ramp/);
  assert.match(ids.roster.innerHTML,/data-review-run-notes="F-002"[^>]*>Review notes/);
  button.onclick({stopPropagation(){}});
  check('selected().id','F-002');
  check('selectedTab','customer');
  assert.equal(ids.notes.value,'Use the ramp');
  assert.equal(ids.savedCustomerNotesText.textContent,'Check in at the front desk');
  ids.notes.value='Unsaved change';
  button.onclick({stopPropagation(){}});
  assert.equal(ids.notes.value,'Unsaved change');
  tap('markNotesReviewed');
  assert.equal(ids.markNotesReviewed.hidden,false);
  ids.notes.value='Use the ramp';
  tap('markNotesReviewed');
  assert.equal(ids.notesReviewStatus.textContent,'Notes reviewed');
  assert.match(ids.roster.innerHTML,/data-review-run-notes="F-002"[^>]*>Notes reviewed/);
  run(`state.trips[1].notes='Try the other ramp';render()`);
  assert.equal(ids.notesReviewStatus.textContent,'Review notes');
  run(`delete state.trips[1].notes;render()`);
  assert.equal(ids.notes.value,'Check in at the front desk');
  assert.equal(ids.savedCustomerNotes.hidden,true);
  context.document.querySelectorAll=originalQuery;
  run(`contactRoster=null;state=simulationDay();selectedTab='dispatch';render()`);
}
assert.equal(ids.textSizeValue.textContent,'Text size 120%','Migrate the old 115% size to the new increment');
assert.equal(ids.textSizeDown.disabled,false);
assert.equal(ids.textSizeUp.disabled,false);
const beforeResize=run('JSON.stringify(state)');
ids.notes.value='Preserve this draft';
for(const size of [130,140,150,150]){
  tap('textSizeUp');
  assert.equal(ids.textSizeValue.textContent,'Text size '+size+'%');
  check('document.documentElement.attributes["data-text-size"]',size);
  check('localStorage.getItem(TEXT_SIZE_STORE)',size);
}
assert.equal(ids.textSizeUp.disabled,true);
for(const size of [140,130,120,110,100,90,80,80]){
  tap('textSizeDown');
  assert.equal(ids.textSizeValue.textContent,'Text size '+size+'%');
  check('document.documentElement.attributes["data-text-size"]',size);
  check('localStorage.getItem(TEXT_SIZE_STORE)',size);
}
assert.equal(ids.textSizeDown.disabled,true);
tap('textSizeUp');
tap('textSizeUp');
assert.equal(ids.textSizeValue.textContent,'Text size 100%');
assert.equal(ids.notes.value,'Preserve this draft');
assert.equal(run('JSON.stringify(state)'),beforeResize);
console.log('Text size arrows move in 10-point steps, stop at 80 and 150, and preserve saved display preferences and in-progress work.');
const advance=n=>{for(let i=0;i<n;i++)tap('customerAdvance');};
check('revenueOpen',false);
tap('revenueToggle');
check('revenueOpen',true);
tap('revenueToggle');
advance(2);
tap('customerBack');
check('selected().status',1);
advance(4);
check('selected().id','F-002');
assert.match(ids.customerMain.innerHTML,/Next run · F-002/i);
assert.equal(ids.customerAdvance,undefined);
check('JSON.parse(localStorage.getItem(STORE)).handoff','F-002');
tap('undo');
check('selected().id','F-001');
check('selected().status',5);
advance(1);
tap('openNextRun');
check('selected().status',0);
assert.match(ids.customerMain.innerHTML,/customer-status-caption">Ride status<\/span><span class="ride-status pending">Pending/);
assert.match(ids.customerMain.innerHTML,/Start Pickup/);
assert.equal(ids.customerAdvance.dataset.holdInstalled,'1');
advance(1);
check('statusText(selected())','En Route to Pickup');
tap('customerBack');
check('statusText(selected())','Pending');
advance(2);
run('overrideStatus(selected(), 0)');
check('statusText(selected())','Pending');
check('Object.keys(selected().actual).length',0);
tap('undo');
check('statusText(selected())','Arrived at Pickup');
run("modifyOutcome(selected(),'Canceled at Door')");
check('state.handoff','F-003');
for(let i=3;i<=8;i++){tap('openNextRun');advance(5);}
check('state.selected',null);
assert.match(ids.customerMain.innerHTML,/No runs remaining/);
check('state.trips.filter(t=>t.outcome).length',8);
assert.equal([...ids.roster.innerHTML.matchAll(/class="trip done"/g)].length,8);
run('state=simulationDay();render()');
check('project()["F-002"].pickup', 552);
check('project()["F-001"].drop',512);
check('project()["F-001"].dropRough',true);
const pendingRow=ids.roster.innerHTML.split('data-trip="F-002"')[1].split('data-trip=')[0];
assert.match(pendingRow,/Scheduled pickup <strong>8:50 AM<\/strong><span class="pickup-timing-badge" data-timing="late" data-shade="1">22 min late/);
assert.match(pendingRow,/9:12 AM/);
assert.doesNotMatch(pendingRow,/\+22 min/);
assert.match(ids.pickupOutlook.innerHTML,/F-002 · Outbound[\s\S]*Scheduled 8:50 AM · ETA 9:12 AM[\s\S]*>22 min late/);
run(`{
  const pickup=(id,who,scheduled,status=0,actual={},outcome=null,kind='Outbound')=>
    ({id,who,scheduled,status,actual,outcome,kind});
  const early=pickup('test-early','On-time rider',500);
  const grace=pickup('test-grace','<Grace & rider>',540,1);
  const late=pickup('test-late','Late return rider',570,0,{},null,'Return');
  const arrived=pickup('test-arrived','Arrived rider',590,2,{'Arrived at Pickup':630});
  const underway=pickup('test-active','On-board rider',600,3);
  const alreadyLogged=pickup('test-logged','Already picked up',605,0,{'Arrived at Pickup':650});
  const canceled=pickup('test-canceled','Canceled rider',610,0,{},'Canceled in Advance');
  const conflict=pickup('test-conflict','Order to confirm',630);
  const unknown=pickup('test-unknown','Missing route',645);
  renderPickupOutlook([late,early,grace,arrived,underway,alreadyLogged,canceled,conflict,unknown],{
    'test-early':{pickup:500,earliest:499},
    'test-grace':{pickup:555,pickupRough:true,earliest:510},
    'test-late':{pickup:586,orderPending:true,earliest:510},
    'test-arrived':{pickup:630},'test-active':{pickup:670},
    'test-logged':{pickup:650},'test-canceled':{pickup:670},
    'test-conflict':{pickup:650,conflict:true}
  });
}`);
const delaySummary=ids.pickupOutlook.innerHTML;
assert.doesNotMatch(delaySummary,/On-time rider|Arrived rider|On-board rider|Already picked up|Canceled rider/);
assert.equal(ids.pickupOutlookSummary.dataset.timing,'late');
assert.equal(ids.pickupOutlookSummary.dataset.shade,1);
assert.equal(ids.pickupOutlookSummaryText.textContent,'1 past grace · 1 within grace · 2 to check');
assert.match(delaySummary,/<li class="pickup-outlook-status" data-direction="[^"]+" data-timing="grace" data-shade="3">[^]*?&lt;Grace &amp; rider&gt;/);
assert.match(delaySummary,/<li class="pickup-outlook-status" data-direction="[^"]+" data-timing="late" data-shade="1">[^]*?Late return rider/);
assert.match(delaySummary,/&lt;Grace &amp; rider&gt;[\s\S]*data-timing="grace"[^>]*>15 min late/);
assert.match(delaySummary,/Late return rider[\s\S]*Return[\s\S]*ETA 9:46 AM · Order pending[\s\S]*data-timing="late"[^>]*>16 min late/);
assert.ok(delaySummary.indexOf('test-grace')<delaySummary.indexOf('test-late'));
assert.match(delaySummary,/ETA 9:15 AM · Rough ETA/);
assert.match(delaySummary,/Order to confirm[\s\S]*data-timing="unknown"[^>]*>Order pending/);
assert.match(delaySummary,/Missing route[\s\S]*data-timing="unknown"[^>]*>ETA unknown/);
run('renderPickupOutlook([{id:"first",scheduled:600,status:0}],{"first":{pickup:615}})');
assert.equal(ids.pickupOutlookSummary.dataset.timing,'grace');
assert.equal(ids.pickupOutlookSummary.dataset.shade,3);
assert.equal(ids.pickupOutlookSummaryText.textContent,'1 within grace');
run('renderPickupOutlook([{id:"first",scheduled:600,status:0},{id:"second",scheduled:600,status:0}],{"first":{pickup:641},"second":{pickup:617}})');
assert.equal(ids.pickupOutlookSummary.dataset.timing,'late');
assert.equal(ids.pickupOutlookSummary.dataset.shade,3,'The longest delay sets the bar shade');
run('renderPickupOutlook([{id:"first",scheduled:600,status:0},{id:"second",scheduled:600,status:0}],{"first":{pickup:600},"second":{pickup:600,orderPending:true}})');
assert.equal(ids.pickupOutlookSummary.dataset.timing,'unknown');
assert.equal(ids.pickupOutlookSummaryText.textContent,'1 to check');
run('renderPickupOutlook([{id:"on-time",scheduled:600,status:0}],{"on-time":{pickup:600}})');
assert.equal(ids.pickupOutlookSummary.dataset.timing,'on-time');
assert.equal(ids.pickupOutlookSummaryText.textContent,'No upcoming pickups are projected late.');
assert.equal(ids.pickupOutlook.innerHTML,'');
run('renderPickupOutlook([], {})');
assert.equal(ids.pickupOutlookSummary.dataset.timing,'unknown');
assert.equal(ids.pickupOutlookSummaryText.textContent,'No pickups remaining.');
console.log('Overview shows late pickups in planned order, distinguishes uncertain forecasts, and excludes pickups already handled.');

const timingBadgeAt=(offset,conflict=false)=>run('pickupTimingBadge({kind:"Return",scheduled:840},{pickup:'+JSON.stringify(offset===null?null:840+offset)+',earliest:830,conflict:'+conflict+'})');
for(const [offset,timing,shade,label] of [
  [-25,'on-time',1,'25 min early'],[-1,'on-time',1,'1 min early'],[0,'on-time',1,'On time'],
  [1,'grace',1,'1 min late'],[5,'grace',1,'5 min late'],[6,'grace',2,'6 min late'],
  [10,'grace',2,'10 min late'],[11,'grace',3,'11 min late'],[15,'grace',3,'15 min late'],
  [16,'late',1,'16 min late'],[25,'late',1,'25 min late'],[26,'late',2,'26 min late'],
  [40,'late',2,'40 min late'],[41,'late',3,'41 min late'],
]){
  const markup=timingBadgeAt(offset);
  assert.ok(markup.includes('data-timing="'+timing+'" data-shade="'+shade+'">'+label),markup);
  assert.equal(markup.includes('Within grace'),timing==='grace');
}
assert.match(timingBadgeAt(null),/data-timing="unknown"[^>]*>ETA unknown/);
assert.match(timingBadgeAt(16,true),/data-timing="unknown"[^>]*>Order pending/);
assert.match(run('pickupTimingBadge({scheduled:null},{pickup:840})'),/ETA unknown/);
console.log('Dispatch pickup badges follow planned arrival, with exact grace and shading boundaries, neutral conflicts, and matching treatment for return pickups.');
tap('refresh');
ids.updateTime.value='08:20';
tap('applyDay');
check('state.clock',500);
check('project()["F-002"].pickup',594);
check('state.trips[1].scheduled',530);
tap('addTrip');
Object.assign(ids.newWho,{value:'X.Y.'});
Object.assign(ids.newTime,{value:'12:00'});
Object.assign(ids.newKind,{value:'Outbound'});
Object.assign(ids.newDrive,{value:'20'});
Object.assign(ids.newApproach,{value:'10'});
tap('saveNew');
check('state.trips.length',9);
check('state.trips.find(t=>t.id==="F-005").reposition',null);
check('project()["F-005"].pickup',772);
check('project()["F-005"].pickupRough',true);
assert.match(ids.roster.innerHTML,/Estimated Pickup Time · 12:52 PM · Rough/);
run('state=simulationDay();state.trips[0].drive=40;state.trips[1].reposition=35;state.trips[1].combinedApproach=null;deviceTime=()=>"07:50";render()');
tap('clockMode');
tap('customerAdvance');
check('state.trips[0].actual["En Route to Pickup"]',470);
run('deviceTime=()=>"08:00"');
tap('customerAdvance');
check('project()["F-001"].pickup',480);
run('deviceTime=()=>"08:10"');
tap('customerAdvance');
check('project()["F-001"].drop',530);
check('project()["F-002"].pickup',565);
run('deviceTime=()=>"09:00"');
tap('customerAdvance');
check('project()["F-001"].drop',540);
check('project()["F-002"].pickup',575);
check('state.trips[1].scheduled',530);
tap('customerAdvance');
check('project()["F-002"].pickup',575);
assert.match(ids.customerMain.innerHTML,/Next run · F-002/i);
tap('openNextRun');
assert.match(ids.customerMain.innerHTML,/customer-status-caption">Ride status<\/span><span class="ride-status pending">Pending/);
tap('plus5');
check('state.clockMode','simulation');
run('state=simulationDay();Object.assign(state.trips[0],{drive:null,driveMiles:20});Object.assign(state.trips[1],{reposition:null,repositionMiles:17.5,combinedApproach:null});render()');
check('project()["F-001"].drop',517);
check('project()["F-002"].pickup',552);
check('project()["F-002"].pickupRough',true);
assert.match(ids.roster.innerHTML,/9:12 AM · Rough/);
run('state.trips[0].drive=36;state.trips[1].reposition=12;render()');
check('project()["F-002"].pickup',525);
check('project()["F-002"].pickupRough',false);
run('state.trips[1].reposition=null;state.trips[1].repositionMiles=null;render()');
check('project()["F-002"].pickup',528);
check('project()["F-002"].pickupRough',true);
tap('addTrip');
Object.assign(ids.newWho,{value:'Z.Z.'});
Object.assign(ids.newTime,{value:'12:00'});
Object.assign(ids.newKind,{value:'Outbound'});
Object.assign(ids.newDrive,{value:''});
Object.assign(ids.newApproach,{value:''});
Object.assign(ids.newDriveMiles,{value:'8.5'});
Object.assign(ids.newApproachMiles,{value:'4.5'});
tap('saveNew');
check('state.trips.find(t=>t.who==="Z.Z.").driveMiles',8.5);
check('state.trips.find(t=>t.who==="Z.Z.").repositionMiles',4.5);
console.log('Passed script checks for Revenue, Back, handoff, persisted selection, Undo, cancellation, and last run.');

run('state=simulationDay();selectedTab="dispatch";render()');
const expected=['pending','to-pickup','at-pickup','to-dropoff','at-dropoff','completed'];
for(let i=0;i<expected.length;i++){
  const row=ids.roster.innerHTML.match(/<div class="trip ([^"]*)" data-pickup-variance="[^"]*" data-trip="F-001"/);
  assert.ok(row);
  assert.equal(row[1].includes('active-run'),i>0&&i<5);
  assert.equal(ids.roster.innerHTML.includes('class="active-run-label">Active'),i>0&&i<5);
  assert.match(ids.roster.innerHTML,new RegExp('class="ride-status '+expected[i]+'"'));
  if(i<expected.length-1){
    assert.match(ids.dispatchCurrentRun.innerHTML,/data-trip-options="F-001"/);
    assert.match(ids.dispatchCurrentRun.innerHTML,new RegExp('class="ride-status '+expected[i]+'"'));
    assert.match(ids.customerMain.innerHTML,new RegExp('class="ride-status '+expected[i]+'"'));
    tap('customerAdvance');
  }
}
assert.match(ids.customerMain.innerHTML,/Next run · F-002/i);
assert.match(ids.dispatchCurrentRun.innerHTML,/data-trip-options="F-002" aria-label="Run 2 · Pending · Status options"/);
check('rideStatus({status:2,outcome:"Canceled at Door"}).includes("canceled-door")',true);
check('rideStatus({status:0,outcome:"Canceled in Advance"}).includes("canceled-advance")',true);
run('state=simulationDay();state.trips[0].status=1;state.selected="F-002";render()');
assert.match(ids.roster.innerHTML,/<div class="trip active-run" data-pickup-variance="[^"]*" data-trip="F-001"/);
assert.match(ids.roster.innerHTML,/<div class="trip selected " data-pickup-variance="[^"]*" data-trip="F-002"/);
assert.match(ids.dispatchCurrentRun.innerHTML,/data-trip-options="F-001" aria-label="Run 1 · En Route to Pickup · Status options"/);
run('state.trips[0].outcome="Canceled at Door";render()');
assert.doesNotMatch(ids.roster.innerHTML,/class="trip [^"]*active-run/);
assert.match(ids.dispatchCurrentRun.innerHTML,/data-trip-options="F-002"/);
for(const tab of ['overview','customer','settings']){
  run('selectedTab='+JSON.stringify(tab)+';render()');
  assert.match(ids.dispatchCurrentRun.innerHTML,/data-trip-options="F-002"/);
  assert.match(ids.dispatchCurrentRun.innerHTML,/Next · Run 2/);
  assert.doesNotMatch(ids.dispatchCurrentRun.innerHTML,/next-pickup-drive/);
}
run('selectedTab="customer";state.trips[0].outcome=null;render()');
assert.match(ids.dispatchCurrentRun.innerHTML,/Current · Run 1.*En Route to Pickup/i);
assert.match(ids.customerMain.innerHTML,/customer-ride-status.*Ride status.*Pending/i);
run('state.trips[0].outcome="Canceled at Door";render()');
run('selectedTab="dispatch";state.trips[1].scheduled=state.trips[2].scheduled;render()');
assert.match(ids.dispatchCurrentRun.innerHTML,/Run 2/);
run('state.trips[1].scheduled=530;render()');
console.log('The shared sticky status follows the active or next run on every Driver tab, and Customer separately shows the viewed ride’s status.');
console.log('All five active stages highlight the full Dispatch row independently of selection and clear the highlight on completion or cancellation.');

const beforeNextDriveTest=run('state');
run(`
  state=simulationDay();state.trips=state.trips.slice(0,3);
  state.trips[0].status=4;
  Object.assign(state.trips[1],{reposition:19,combinedApproach:null});
  render();
`);
assert.match(ids.dispatchCurrentRun.innerHTML,/<\/button><div class="next-pickup-drive">/);
assert.match(ids.dispatchCurrentRun.innerHTML,/Next pickup · Run 2<\/span><strong>19 min drive<\/strong>.*After drop-off/);
run('state.trips[1].reposition=null;render()');
assert.match(ids.dispatchCurrentRun.innerHTML,/15 min drive<\/strong>.*After drop-off · Rough/);
run('state.trips[1].scheduled=state.trips[2].scheduled;render()');
assert.match(ids.dispatchCurrentRun.innerHTML,/Next pickup · Run 2.*15 min drive/);
run(`
  state.trips[1].outcome='Canceled in Advance';state.trips[2].pickupArea=state.trips[0].dropArea;render();
`);
assert.match(ids.dispatchCurrentRun.innerHTML,/Next pickup · Run 3<\/span><strong>0 min drive<\/strong>.*Same location/);
run(`
  Object.assign(state.trips[0],{status:6,outcome:'Completed',actual:{Finished:state.clock}});
  selectNextRun();render();
`);
assert.match(ids.dispatchCurrentRun.innerHTML,/Run 3 · Pending · Status options/);
assert.match(ids.dispatchCurrentRun.innerHTML,/Next pickup · Run 3<\/span><strong>0 min drive/);
run('state.trips[2].status=1;render()');
assert.doesNotMatch(ids.dispatchCurrentRun.innerHTML,/next-pickup-drive/);
context.beforeNextDriveTest=beforeNextDriveTest;
run('state=beforeNextDriveTest;render()');
console.log('The next-pickup drive bar follows the current drop-off, skips canceled runs, and handles same-stop pickups, rough estimates, conflicts, and the final run.');

function adjust(id,kind,min,value,...steps){
  const input=ids[id];
  Object.assign(input,{min:String(min),value});
  input.dataset.quickKind=kind;
  for(const step of steps)contextAdjust(input,step);
  return input.value;
}
const contextAdjust=run('adjustQuickField');
run('state=simulationDay();render()');
tap('refresh');
assert.match(ids.modalRoot.innerHTML,/data-quick-id="updateTime" data-step="-60"/);
assert.equal(adjust('updateTime','time',0,'08:58','5','1'),'09:04');
tap('applyDay');
check('state.clock',544);
tap('addTrip');
assert.match(ids.modalRoot.innerHTML,/id="newWho" placeholder="Test 9"/);
assert.equal(adjust('newTime','time',0,'09:05','60','-5','1'),'10:01');
Object.assign(ids.newKind,{value:'Outbound'});
assert.equal(adjust('newDrive','minutes',1,'','-5'),'');
assert.equal(adjust('newDrive','minutes',1,'','5','5','1'),'11');
assert.equal(adjust('newApproach','minutes',0,'','5','-1'),'4');
assert.equal(adjust('newDriveMiles','miles',0.1,'','1','0.1','0.1'),'1.2');
assert.equal(adjust('newApproachMiles','miles',0,'0.9','0.1','clear'),'');
tap('saveNew');
check('state.trips.find(t=>t.who==="Test 9").scheduled',601);
check('state.trips.find(t=>t.who==="Test 9").drive',11);
check('state.trips.find(t=>t.who==="Test 9").reposition',4);
check('state.trips.find(t=>t.who==="Test 9").driveMiles',1.2);
check('state.trips.find(t=>t.who==="Test 9").repositionMiles',null);
run('let testTime;requestTime("Test time adjustment","Test time",360,t=>testTime=t)');
assert.equal(adjust('quickTime','time',0,'00:02','-5'),'00:00');
assert.equal(adjust('quickTime','time',0,'23:58','5'),'23:59');
assert.equal(adjust('quickTime','time',0,'06:00','5','1'),'06:06');
tap('saveQuickTime');
check('testTime',366);
console.log('Quick entry handles time increments, drive minutes, decimal mileage, clearing and keyboard-free test assignment creation.');


run(`state=simulationDay();
  Object.assign(state.trips[0],{drive:40});
  Object.assign(state.trips[1],{reposition:35,combinedApproach:null});
  deviceTime=()=>'07:40';render()`);
tap('clockMode');
run('deviceTime=()=>"07:45"');
tap('customerAdvance');
check('project()["F-002"].pickup',559);
run('deviceTime=()=>"08:00"');
tap('customerAdvance');
check('project()["F-002"].pickup',562);
assert.match(ids.roster.innerHTML,/Arrived 8:00 AM/);
run('deviceTime=()=>"08:10"');
tap('customerAdvance');
check('project()["F-001"].drop',530);
check('project()["F-002"].pickup',565);
assert.match(ids.customerMain.innerHTML,/Pickup wait 10m/);
check('state.trips[0].actual["En Route to Drop-Off"]',490);
run('deviceTime=()=>"09:01"');
tap('customerAdvance');
check('project()["F-001"].drop',541);
check('project()["F-002"].pickup',576);
assert.equal(ids.betweenRuns.hidden,true);
run('deviceTime=()=>"09:13"');
tap('customerAdvance');
check('state.trips[0].actual.Finished',553);
check('forecastTime()',553);
check('project()["F-002"].pickup',588);
check('state.trips[1].scheduled',530);
assert.match(ids.betweenRuns.innerHTML,/58 min short before scheduled pickup/);
assert.match(run('tripWaits(state.trips[0])'),/Drop-off handoff 12m/);
tap('undo');
check('forecastTime()',553);
check('state.trips[0].actual.Finished',undefined);
check('project()["F-002"].pickup',588);
tap('customerAdvance');
tap('openNextRun');
run('deviceTime=()=>"09:30"');
tap('customerAdvance');
check('project()["F-002"].pickup',605);
check('state.trips[1].actual["En Route to Pickup"]',570);

run(`state=simulationDay();
  state.trips[0].reposition=null;
  state.trips[0].repositionMiles=null;
  state.trips[1].scheduled=state.trips[0].scheduled;
  state.selected=null;
  render()`);
assert.match(ids.pickupConflictDetails.innerHTML,/Schedule conflict · 8:00 AM · F-001, F-002/);
check('selected().id','F-001');
check('project()["F-001"].pickup',470);
check('project()["F-002"].pickup>=project()["F-001"].drop',true);
check('!!project()["F-003"].orderPending',false);
assert.match(ids.roster.innerHTML,/Ignore this run/);
run('togglePlanRun("F-001")');
assert.match(ids.roster.innerHTML,/This run is being ignored/);
check('nextActive().id','F-002');
check('project()["F-001"].ignored',true);
check('state.trips[0].outcome==null || !state.trips[0].outcome',true);
run('togglePlanRun("F-001")');
check('nextActive().id','F-001');
assert.doesNotMatch(ids.roster.innerHTML,/This run is being ignored/);
run('state.trips.forEach(t=>togglePlanRun(t.id));render()');
check('routeOrder().length',0);
run('state.trips.forEach(t=>togglePlanRun(t.id));render()');
run('state.trips[1].scheduled=530;render()');
check('project()["F-001"].pickup',470);
assert.match(ids.checkpoints.innerHTML,/Wake Up/);
assert.match(ids.checkpoints.innerHTML,/Arrive Home/);
assert.match(ids.checkpoints.innerHTML,/Leave Garage/);
assert.doesNotMatch(ids.checkpoints.innerHTML,/Leave for Work|Arrive at Work|Arrive Back at Garage/);
console.log('On Board and Finish Run anchor the live forecast, which also accounts for elapsed time. Logged timestamps, waits, Undo and conflicts are preserved.');


run(`state=simulationDay();
  const times=[495,540,585,690,840,840];
  state.trips=state.trips.slice(0,times.length);
  state.trips.forEach((t,i)=>Object.assign(t,{scheduled:times[i],drive:null,reposition:null,combinedApproach:null}));
  render()`);
check('Object.values(project()).every(t=>Number.isFinite(t.pickup)&&Number.isFinite(t.drop))',true);
check('project()["F-001"].pickup',485);
check('project()["F-001"].drop',527);
check('project()["F-002"].pickup',542);
check('project()["F-002"].dropRough',true);
check('project()["F-004"].pickup',680);
check('project()["F-005"].pickup',830);
check('project()["F-006"].pickup>=project()["F-005"].drop',true);
check('state.trips.map(t=>t.scheduled).join(",")','495,540,585,690,840,840');
assert.match(ids.pickupConflictDetails.innerHTML,/2:00 PM · F-005, F-006/);
assert.match(ids.roster.innerHTML,/Estimated Drop-Off Time · 2:32 PM/);
console.log('All six runs have provisional times before departure, including both alternatives in the 2:00 PM conflict.');

run(`{state=simulationDay();
  state.trips=state.trips.slice(0,6);
  const times=[495,540,585,690,840,840];
  state.trips.forEach((t,i)=>Object.assign(t,{scheduled:times[i],drive:null,reposition:null,combinedApproach:null}));
  const [first,second,outbound,returnRun]=state.trips;
  first.outcome=second.outcome='Canceled in Advance';
  state.trips.slice(3).forEach(t=>t.kind='Return');
  Object.assign(outbound,{who:'Test C',status:6,outcome:'Completed',
    actual:{'Arrived at Pickup':600,'Arrived at Drop-Off':625,Finished:625}});
  Object.assign(returnRun,{who:'Test C',pickupArea:outbound.dropArea.toUpperCase(),dropArea:outbound.pickupArea,reposition:15});
  state.clock=state.forecastClock=625;
  state.selected=state.handoff=returnRun.id;
  loadRouteScenario(state);
  render()}`);
check('selected().who','P.C.');
check('project()["F-004"].connection.minutes',0);
check('project()["F-004"].connection.roundTrip',true);
check('project()["F-004"].pickup',680);
check('project()["F-004"].drop',722);
assert.equal(ids.betweenRuns.hidden,true);
assert.match(ids.roster.innerHTML,/Available time: 55 min[\s\S]*Drive to next pickup: 0 min/);
assert.match(ids.customerMain.innerHTML,/Same-location return · 0 min drive/);
assert.match(ids.pickupConflictDetails.innerHTML,/2:00 PM · F-005, F-006/);
tap('openNextRun');
run('deviceTime=()=>"10:31"');
tap('clockMode');
advance(2);
check('selected().actual["Arrived at Pickup"]',631);
check('project()["F-004"].drop',722);
run('deviceTime=()=>"11:32"');
advance(1);
check('project()["F-004"].drop',727);
tap('customerBack');
check('forecastTime()',692);
check('project()["F-004"].drop',734);
run('deviceTime=()=>"13:34"');
advance(1);
check('project()["F-004"].drop',849);
check('project()["F-005"].pickup',864);
check('project()["F-006"].pickup>=project()["F-005"].drop',true);
assert.match(ids.pickupConflictDetails.innerHTML,/2:00 PM · F-005, F-006/);
assert.match(ids.warnings.innerHTML,/F-005 · Return pickup 24m late/);
assert.match(ids.warnings.innerHTML,/F-006 · Return pickup [0-9]+m late/);
console.log('Nov 18 replay recognizes the return location, preserves schedule and conflict, and carries the boarding delay into both 2:00 PM options.');

run(`state=simulationDay();
  state.trips=state.trips.slice(0,2);
  Object.assign(state.trips[0],{drive:35,reposition:15});
  Object.assign(state.trips[1],{scheduled:540,reposition:15,combinedApproach:null});
  delete state.clockMode;
  state.forecastClock=420;
  deviceTime=()=>'07:40';
  render()`);
check('usesDeviceTime()',true);
assert.equal(ids.clockTop.textContent,'7:40 AM');
assert.match(ids.roster.innerHTML,/Estimated Pickup Time · 8:52 AM/);
ids.notes.value='Unsaved fictional note';
ids.firstDrive.value='42';
const beforeTick=run('JSON.stringify(state)');
run('deviceTime=()=>"08:25"');
onInterval();
assert.equal(ids.clockTop.textContent,'8:25 AM');
assert.match(ids.roster.innerHTML,/Estimated Pickup Time · 9:37 AM/);
assert.equal(ids.notes.value,'Unsaved fictional note');
assert.equal(ids.firstDrive.value,'42');
check('JSON.stringify(state)',beforeTick);
check('state.trips[1].scheduled',540);
assert.equal(ids.revenueBody.hidden,true);

documentEvents.pointerdown({pointerId:1});
run('deviceTime=()=>"08:26"');
onInterval();
assert.equal(ids.clockTop.textContent,'8:26 AM');
assert.match(ids.roster.innerHTML,/Estimated Pickup Time · 9:37 AM/);
documentEvents.pointerup({pointerId:1});
ids.modalRoot.hidden=false;
run('deviceTime=()=>"08:27"');
onInterval();
assert.equal(ids.clockTop.textContent,'8:27 AM');
assert.match(ids.roster.innerHTML,/Estimated Pickup Time · 9:37 AM/);
ids.modalRoot.hidden=true;
run('document.visibilityState="hidden";deviceTime=()=>"08:28"');
onInterval();
assert.equal(ids.clockTop.textContent,'8:27 AM');
run('document.visibilityState="visible";deviceTime=()=>"08:30"');
documentEvents.visibilitychange();
assert.equal(ids.clockTop.textContent,'8:30 AM');
assert.match(ids.roster.innerHTML,/Estimated Pickup Time · 9:42 AM/);
run('deviceTime=()=>"08:31"');
tap('refresh');
assert.equal(ids.clockTop.textContent,'8:31 AM');
check('JSON.stringify(state)',beforeTick);

tap('customerAdvance');
check('state.trips[0].actual["En Route to Pickup"]',511);
run('deviceTime=()=>"08:37"');
onInterval();
check('project()["F-001"].pickup',526);
tap('customerAdvance');
check('state.trips[0].actual["Arrived at Pickup"]',517);
run('deviceTime=()=>"08:55"');
onInterval();
check('project()["F-001"].drop',577);
check('state.trips[0].actual["Arrived at Pickup"]',517);
run('Object.assign(state.trips[0],{status:3});state.trips[0].actual["On Board"]=535;render()'); // Legacy saved ride
check('project()["F-001"].drop',570);
run('deviceTime=()=>"09:35"');
onInterval();
check('project()["F-001"].drop',610);
check('project()["F-002"].pickup',625);
check('state.trips[0].actual["On Board"]',535);

tap('clockMode');
const simulationTime=run('currentTime()');
assert.match(ids.planningClockTop.textContent,/Simulation time/);
run('deviceTime=()=>"10:00"');
onInterval();
assert.equal(ids.clockTop.textContent,'10:00 AM');
check('currentTime()',simulationTime);
check('usesDeviceTime()',false);
console.log('Device time is automatic by default and refreshes pending, in-progress, and later trips without overwriting events or drafts. Simulation and browser resume work separately.');

run(`{
  state=simulationDay();
  const times=[495,540,585,690,840,840];
  const [first,second,outbound,returnTrip,fifth,sixth]=state.trips;
  state.trips.length=times.length;
  state.trips.forEach((t,i)=>Object.assign(t,{scheduled:times[i],drive:null,reposition:null,combinedApproach:null}));
  first.outcome=second.outcome='Canceled in Advance';
  Object.assign(outbound,{status:6,outcome:'Completed',actual:{'Arrived at Drop-Off':625,Finished:625}});
  Object.assign(returnTrip,{pickupArea:outbound.dropArea,dropArea:outbound.pickupArea});
  fifth.pickupArea='Huntington Public Library area, Huntington, NY';
  fifth.reposition=25;
  sixth.reposition=55;
  state.selected=returnTrip.id;
  state.clock=state.forecastClock=625;
  deviceTime=()=>'10:51';
  render();
}`);
tap('clockMode');
check('project()["F-004"].earliest',651);
check('project()["F-005"].earliest',666);
check('project()["F-006"].earliest',666);
check('project()["F-005"].pickup',830);
check('project()["F-006"].pickup>=project()["F-005"].drop',true);
check('project()["F-006"].earliestRough',true);
assert.match(ids.pickupConflictDetails.innerHTML,/2:00 PM · F-005, F-006/);
advance(2);
check('project()["F-004"].earliest',651);
check('project()["F-005"].earliest',666);
run('deviceTime=()=>"11:01"');
onInterval();

run('deviceTime=()=>"11:32"');
advance(1);
check('state.trips[3].actual["On Board"]',692);
check('project()["F-004"].earliest',undefined);
check('project()["F-005"].earliest',752);
check('project()["F-006"].earliest',742);
run('deviceTime=()=>"12:05"');
advance(1);
check('project()["F-004"].drop',725);
check('project()["F-005"].earliest',750);
run('deviceTime=()=>"12:15"');
advance(1);
check('state.trips[3].actual.Finished',735);
check('project()["F-005"].earliest',760);
check('project()["F-006"].earliest',750);
check('project()["F-005"].afterRide',false);
check('project()["F-005"].pickup',830);
check('project()["F-006"].pickup>=project()["F-005"].drop',true);
assert.match(ids.pickupConflictDetails.innerHTML,/2:00 PM · F-005, F-006/);
tap('undo');
check('project()["F-005"].afterRide',true);
check('state.trips[3].actual.Finished',undefined);
console.log('Every remaining pickup has a separate rolling early-arrival option, including both 2 PM choices, same-location returns, boarding, handoff, completion, and Undo.');

run(`{
  state=simulationDay();
  state.clockMode='device';
  state.trips=state.trips.slice(0,3);
  const [ride,next,later]=state.trips;
  Object.assign(ride,{drive:null,driveMiles:17.5,scheduledDrop:600,status:3,actual:{'On Board':540}});
  Object.assign(next,{scheduled:595,drive:20,reposition:null,repositionMiles:7.5,combinedApproach:null});
  Object.assign(later,{scheduled:630,drive:25,reposition:10,combinedApproach:null});
  state.selected=ride.id;
  deviceTime=()=>'09:00';
  render();
}`);
assert.equal(ids.updateRideEta,undefined);
check('project()["F-001"].drop',575);
check('project()["F-002"].earliest',590);
assert.match(ids.roster.innerHTML,/<strong>10:00 AM<\/strong>[\s\S]*Estimated Drop-Off Time · 9:35 AM/);
assert.match(ids.roster.innerHTML,/class="ride-timing"[\s\S]*Estimated Drop-Off Time/);
run('deviceTime=()=>"09:12"');
onInterval();
check('project()["F-001"].drop',587);
check('project()["F-002"].earliest',602);
check('state.trips[0].actual["On Board"]',540);
run('deviceTime=()=>"09:13"');
advance(1);
check('state.trips[0].actual["En Route to Drop-Off"]',553);
check('project()["F-001"].drop',588);
check('project()["F-002"].earliest',603);
check('project()["F-003"].pickup',640);
check('state.trips[1].scheduled',595);
assert.match(ids.activePanel.innerHTML,/<strong>10:00 AM<\/strong>[\s\S]*Estimated Drop-Off Time · 9:48 AM/);
assert.match(ids.customerMain.innerHTML,/scheduled-time">10:00 AM[\s\S]*live-time">9:48 AM[\s\S]*Live drop-off estimate/);

run('state=loadRouteScenario(JSON.parse(localStorage.getItem(STORE)));deviceTime=()=>"09:44";render()');
check('project()["F-002"].earliest',603);
run('deviceTime=()=>"09:52"');
onInterval();
check('project()["F-001"].overdueSince',588);
check('project()["F-001"].drop',null);
check('project()["F-002"].pickup',null);
check('project()["F-002"].earliest',undefined);
assert.match(ids.roster.innerHTML,/Waiting on earlier run/);
assert.match(ids.pickupOutlook.innerHTML,/F-002 · Outbound[\s\S]*Waiting on earlier run/);
assert.match(ids.roster.innerHTML,/Drop-off overdue since 9:48 AM/);
assert.doesNotMatch(ids.activePanel.innerHTML,/Estimated Drop-Off Time · 9:52 AM/);
run('deviceTime=()=>"09:54"');
advance(1);
check('project()["F-001"].drop',594);
check('project()["F-002"].earliest',609);
check('project()["F-002"].waitingForEta',false);
assert.match(ids.roster.innerHTML,/<strong>10:00 AM<\/strong><div class="dropoff-detail">Actual arrival · 9:54 AM/);
run('deviceTime=()=>"10:02"');
advance(1);
check('state.trips[0].actual.Finished',602);
check('project()["F-002"].earliest',617);
check('project()["F-002"].afterRide',false);
check('state.trips[0].scheduledDrop',600);
console.log('Drop-off and pickup ETAs follow departure, arrival, clock ticks and Finish Run automatically. Scheduled drop-offs stay separate from estimates and actuals.');

run(`{
  state=simulationDay();
  state.clockMode='device';
  state.serviceDate=localServiceDate();
  state.trips=state.trips.slice(0,2);
  const [current,next]=state.trips;
  Object.assign(current,{scheduled:540,drive:20,reposition:15,status:1,actual:{'En Route to Pickup':540}});
  Object.assign(next,{scheduled:570,pickupArea:current.dropArea,reposition:0,combinedApproach:null});
  state.selected=current.id;
  deviceTime=()=>'09:14';
  render();
}`);
check('project()["F-001"].pickup',555);
run('deviceTime=()=>"09:15"');
onInterval();
check('project()["F-001"].pickup',null);
check('project()["F-001"].earliest',undefined);
check('project()["F-002"].pickup',null);
assert.match(ids.roster.innerHTML,/Pickup ETA expired · Update ETAs/);
assert.match(ids.customerMain.innerHTML,/Pickup ETA unavailable/);
assert.match(ids.pickupOutlook.innerHTML,/Pickup ETA expired/);
run('deviceTime=()=>"09:20"');
onInterval();
check('project()["F-001"].pickupOverdueSince',555);
check('state.trips[0].actual["Arrived at Pickup"]',undefined);
run(`routingProvider={connection:t=>t.id==='F-001'?{minutes:8,asOfMinute:560,remaining:true,google:true,rough:false}:null,ride:()=>null,tick(){}};render()`);
check('project()["F-001"].pickup',568);
assert.match(ids.roster.innerHTML,/Estimated Arrival at Pickup · 9:28 AM · Google traffic/);
run(`routingProvider=null;
  Object.assign(state.trips[0],{status:4,actual:{'Arrived at Pickup':562,'On Board':570,'En Route to Drop-Off':571}});
  deviceTime=()=>'09:55';render()`);
check('project()["F-001"].overdueSince',591);
check('project()["F-002"].connection.sameStop',true);
check('project()["F-002"].pickup',null);
check('project()["F-002"].earliest',undefined);
advance(1);
check('project()["F-001"].drop',595);
check('project()["F-002"].pickup',595);
check('state.trips[1].scheduled',570);
console.log('Expired active pickup or drop-off ETAs never become the device clock. A fresh route restores a forecast, and a logged arrival permits a legitimate same-stop pickup time.');

run(`{
  state=simulationDay();
  state.clockMode='device';
  state.serviceDate=localServiceDate();
  state.trips=state.trips.slice(0,2);
  const [finished,next]=state.trips;
  Object.assign(finished,{status:6,outcome:'Completed',actual:{Finished:580}});
  Object.assign(next,{scheduled:595,pickupArea:finished.dropArea,status:0,combinedApproach:null});
  state.selected=next.id;
  deviceTime=()=>'10:00';
  render();
}`);
check('project()["F-002"].pickup',600);
assert.match(ids.customerMain.innerHTML,/Pickup ETA unavailable/);
assert.match(ids.customerMain.innerHTML,/If still at the last stop/);
assert.doesNotMatch(ids.customerMain.innerHTML,/live-time">10:00 AM/);
run('state.trips[1].status=2;state.trips[1].actual={"Arrived at Pickup":600};render()');
assert.match(ids.customerMain.innerHTML,/live-time">10:00 AM<\/div><div class="small">Arrived at pickup/);
run(`{
  state=simulationDay();state.clockMode='device';state.serviceDate=localServiceDate();state.trips=state.trips.slice(0,2);
  const [pending,active]=state.trips;
  Object.assign(pending,{scheduled:595,status:0,reposition:12});
  Object.assign(active,{scheduled:595,status:1,actual:{'En Route to Pickup':570},reposition:10,combinedApproach:null});
  state.selected=active.id;deviceTime=()=>'10:00';render();
}`);
check('project()["F-002"].pickup',null);
assert.match(ids.customerMain.innerHTML,/Pickup ETA expired/);
run(`routingProvider={
  connection:t=>t.id==='F-002'?{minutes:8,asOfMinute:600,remaining:true,google:true,rough:false}:null,
  ride:()=>null,tick(){}
};render();`);
check('project()["F-002"].pickup',608);
run('deviceTime=()=>"10:02"');
onInterval();
check('project()["F-002"].pickup',608);
assert.match(ids.customerMain.innerHTML,/live-time">10:08 AM<\/div><div class="small">Live arrival estimate/);
run('routingProvider=null');

run('state=simulationDay();render()');
tap('addTrip');
Object.assign(ids.newWho,{value:'Z.Z.'});
Object.assign(ids.newTime,{value:'12:00'});
Object.assign(ids.newDropTime,{value:'12:45'});
Object.assign(ids.newKind,{value:'Outbound'});
tap('saveNew');
check('state.trips.find(t=>t.who==="Z.Z.").scheduledDrop',765);
assert.match(ids.roster.innerHTML,/Estimated Drop-Off Time[\s\S]*Scheduled drop-off 12:45 PM/);
run('editTrip(state.trips.find(t=>t.who==="Z.Z."))');
assert.match(ids.modalRoot.innerHTML,/eDropTime" type="time" value="12:45"/);
ids.eWho.value='Z.Z.';
ids.eTime.value='12:00';
ids.eDropTime.value='';
tap('saveTrip');
check('state.trips.find(t=>t.who==="Z.Z.").scheduledDrop',null);
console.log('Scheduled drop-off times can be saved or cleared on a trip. Legacy manifests continue to render with an empty schedule field.');

run(`{
  state=simulationDay();
  state.clockMode='device';
  state.trips=state.trips.slice(0,3);
  const [finished,next,other]=state.trips;
  Object.assign(finished,{status:6,outcome:'Completed',
    actual:{'Arrived at Drop-Off':700,Finished:705}});
  Object.assign(next,{scheduled:840,scheduledDrop:900,drive:30,reposition:20,combinedApproach:null,
    pickupArea:'Huntington Public Library area, Huntington, NY'});
  Object.assign(other,{scheduled:840,drive:null,driveMiles:5,reposition:15,combinedApproach:null,
    pickupArea:'Brentwood LIRR Station area, Brentwood, NY'});
  state.selected=next.id;
  deviceTime=()=>'12:00';
  render();
}`);
check('project()["F-002"].earliest',740);
check('project()["F-002"].earliestDrop',777);
check('project()["F-003"].earliestDrop',752);
check('project()["F-002"].drop',867);
check('state.trips[1].scheduledDrop',900);
assert.match(ids.pickupConflictDetails.innerHTML,/2:00 PM · F-002, F-003/);
run('deviceTime=()=>"12:05"');
onInterval();
check('project()["F-002"].earliestDrop',782);
advance(3);
check('state.trips[1].actual["On Board"]',725);
check('project()["F-002"].earliestDrop',undefined);
check('project()["F-002"].drop',755);
check('project()["F-003"].earliestDrop',787);
run('deviceTime=()=>"12:36"');
onInterval();
check('project()["F-003"].waitingForEta',true);
check('project()["F-003"].earliestDrop',undefined);
advance(1);
check('project()["F-003"].afterHandoff',true);
run('deviceTime=()=>"12:40"');
advance(1);
check('project()["F-003"].earliestDrop',792);
check('state.trips[1].scheduledDrop',900);
tap('undo');
check('project()["F-003"].afterHandoff',true);
check('project()["F-003"].earliestDrop',792);
console.log('If-next drop-offs match the displayed earliest pickup plus boarding and ride time, move with the clock and trip status, and preserve scheduled times and conflicts.');


run('state=simulationDay();state.trips=state.trips.slice(0,4);Object.assign(state.trips[0],{status:5,actual:{"On Board":480,"Arrived at Drop-Off":510},fare:null,driveMiles:10});Object.assign(state.trips[1],{fare:null,driveMiles:20});Object.assign(state.trips[2],{fare:null,driveMiles:5});Object.assign(state.trips[3],{status:6,outcome:"Canceled in Advance",fare:999});state.selected="F-001";state.clock=state.forecastClock=515;revenueOpen=false;render();');
check('tripRevenue(state.trips[0]).cents',4559);
check('revenue().vehicle',0);
check('revenue().pending',156.12);
check('revenue().missing',0);
check('revenue().done',0);
assert.equal(ids.revenueBody.hidden,true);
tap('revenueToggle');
assert.doesNotMatch(ids.revenueBody.innerHTML,/Set Fare/);
assert.match(ids.revenueBody.innerHTML,/Remaining \$156.12 · Projected day total \$156.12/);
assert.match(ids.revenueBody.innerHTML,/\$45.59 · Estimate/);
assert.match(ids.revenueBody.innerHTML,/10.0 loaded mi/);
advance(1);
check('revenue().vehicle',45.59);
check('revenue().pending',110.53);
check('revenue().total',156.12);
check('revenue().done',1);
tap('undo');
check('revenue().vehicle',0);
check('revenue().pending',156.12);
advance(1);
run('modifyOutcome(state.trips[0],"Canceled in Advance")');
check('revenue().vehicle',0);
check('revenue().total',110.53);
tap('undo');
check('revenue().vehicle',45.59);
run('change("Recorded test fare",()=>state.trips[0].fare=60.15)');
check('revenue().vehicle',60.15);
check('tripRevenue(state.trips[0]).estimated',false);
run('state=loadRouteScenario(JSON.parse(localStorage.getItem(STORE)));render()');
check('revenue().vehicle',60.15);
tap('undo');
check('revenue().vehicle',45.59);
run('state.trips[0].fare=0');
check('tripRevenue(state.trips[0]).cents',0);
check('tripRevenue(state.trips[0]).estimated',false);
run('state.trips[0].fare=null');
check('tripRevenue(state.trips[0]).cents',4559);
check('fareCents("")',null);
check('fareCents(null)',null);
check('fareCents(false)',null);
check('fareCents("52.25")',5225);
check('fareCents("50x")',null);
check('fareCents(-1)',null);
check('fareCents("10001")',null);
run('state=simulationDay();delete state.trips[0].fare;state.trips[0].revenue="32.10";state.trips[1].fare=null;state.trips[1].revenue=99;loadRouteScenario(state);');
check('tripRevenue(state.trips[0]).cents',3210);
check('tripRevenue(state.trips[1]).estimated',true);
check('revenueTown("Patchogue-Medford Library area, Patchogue, NY")[0]','patchogue');
run('const townTrip={fare:null,drive:null,driveMiles:null,pickupArea:"Patchogue LIRR Station area, Patchogue, NY",dropArea:"Huntington LIRR Station area, Huntington Station, NY"}');
const forward=run('tripRevenue(townTrip)');
assert.equal(forward.estimated,true);
assert.match(forward.source,/patchogue → huntington station/);
assert.ok(forward.miles>25&&forward.miles<30);
run('const reverseTrip={...townTrip,pickupArea:townTrip.dropArea,dropArea:townTrip.pickupArea}');
check('tripRevenue(reverseTrip).cents',forward.cents);
check('tripRevenue({...townTrip,driveMiles:0}).cents',689);
check('tripRevenue({...townTrip,driveMiles:1.5}).cents',1270);
check('revenueMiles({...townTrip,dropArea:townTrip.pickupArea,drive:20}).miles',10);
check('revenueMiles({...townTrip,dropArea:townTrip.pickupArea}).miles',3);

check('revenueTown("Wyandanch Library area, Wyandanch, NY")[0]','wyandanch');
check('revenueTown("Public library area, Suite 2, Wheatley Heights, NY 11798")[0]','wheatley heights');
check('revenueTown("Town Library St. James NY 11780")[0]','st. james');
check('revenueTown("Amityville, NY")[0]','amityville');
check('revenueTown("Public library area, Wheatley Heights, NY11798, USA")[0]','wheatley heights');
check('revenueTown("Bay Shore Road, Unknownville, NY")',undefined);
check('revenueTown("", "Wheatley Heights")[0]','wheatley heights');
run('const wheatleyRun={pickupArea:"Public library area, Wheatley Heights, NY 11798",dropArea:"Public park area, Bay Shore, NY 11706"};');
const wheatleyMiles=run('revenueMiles(wheatleyRun)');
assert.ok(wheatleyMiles.miles>8&&wheatleyMiles.miles<10);
assert.match(wheatleyMiles.source,/Town distance estimate/);
assert.match(run('runMileageBox(wheatleyRun)'),/Est\. run mileage/);
assert.match(run('runMileageBox({pickupArea:"Unknown stop",dropArea:"Unknown stop"})'),/Unavailable/);
run('const roadMiles={pickup:wheatleyRun.pickupArea,dropoff:wheatleyRun.dropArea,miles:11.2}');
check('revenueMiles({...wheatleyRun,driveMiles:9,driveMilesEstimated:true,loadedRoute:roadMiles}).miles',11.2);
check('revenueMiles({...wheatleyRun,driveMiles:10.2,loadedRoute:roadMiles}).miles',10.2);
check('revenueMiles({...wheatleyRun,dropArea:"Public library area, Amityville, NY",loadedRoute:roadMiles}).source','wheatley heights → amityville · Town distance estimate');
run('state=simulationDay(); const localRun=state.trips[0]; Object.assign(localRun,wheatleyRun,{drive:null,driveMiles:null}); render()');
assert.match(ids.roster.innerHTML,/wheatley heights → bay shore · Town distance estimate[^>]*>Est\. run mileage/);
run('localRun.status=1; render()');
assert.match(ids.roster.innerHTML,/wheatley heights → bay shore · Town distance estimate[^>]*>Est\. run mileage/);
run('localRun.driveMiles=9; localRun.driveMilesEstimated=true; localRun.loadedRoute=roadMiles; editTrip(localRun)');
ids.eWho.value='Mileage test';
ids.eTime.value='08:00';
ids.eDriveMiles.value='10.2';
tap('saveTrip');
check('localRun.driveMilesEstimated',false);
check('revenueMiles(localRun).miles',10.2);
console.log('Run mileage covers missing localities and address variants, persists in active rows, prefers current Google miles over estimates, and respects manual corrections.');
check('tripRevenue({fare:null,pickupArea:"Unknown",dropArea:"Unknown"}).cents',null);
run('state=simulationDay();render()');
check('state.trips.every(t=>Number.isFinite(tripRevenue(t).cents))',true);
check('revenue().missing',0);
assert.equal(ids.revenueBody.hidden,false);
assert.match(ids.revenueBody.innerHTML,/Suffolk published rate estimate/);
console.log('Published livery estimates populate automatically from loaded miles or town distance, carry through Finish Run, exclude cancellations, and preserve saved fares and Undo.');

run('state=simulationDay();state.checkpoints={"Leave Garage":440,"Wake Up":420,"Arrive Home":1020};render()');
assert.match(ids.checkpoints.innerHTML,/Wake Up · Estimated 6:27 AM/);
assert.doesNotMatch(ids.checkpoints.innerHTML,/<button|data-checkpoint=|Tap to log|Hold to edit|✓/);
assert.equal([...ids.checkpoints.innerHTML.matchAll(/class="checkpoint-info"/g)].length,3);
assert.match(ids.checkpoints.innerHTML,/Leave Garage · Estimated 7:26 AM/);
for(const id of ['wakeCheckpoint','garageCheckpoint','homeCheckpoint']){
  assert.equal(ids[id].onclick,undefined);
  assert.equal(ids[id].pointerdown,undefined);
  assert.equal(ids[id].dataset.holdInstalled,undefined);
}
const homeBefore=ids.checkpoints.innerHTML.match(/id="homeCheckpoint"[\s\S]*$/)[0];
run('state.trips[0].scheduled+=30;render()');
assert.match(ids.checkpoints.innerHTML,/Wake Up · Estimated 6:57 AM/);
assert.match(ids.checkpoints.innerHTML,/Leave Garage · Estimated 7:56 AM/);
run('state.settings.firstDrive+=10;render()');
assert.match(ids.checkpoints.innerHTML,/Leave Garage · Estimated 7:46 AM/);
run('state.trips.at(-1).drive+=20;render()');
assert.notEqual(ids.checkpoints.innerHTML.match(/id="homeCheckpoint"[\s\S]*$/)[0],homeBefore);
check('state.checkpoints["Wake Up"]',420);
check('state.checkpoints["Arrive Home"]',1020);
check('state.checkpoints["Leave Garage"]',440);
check('displayTheme','night');
tap('themeToggle');
check('displayTheme','day');
check('document.documentElement.attributes["data-theme"]','day');
check('localStorage.getItem(DISPLAY_STORE)','day');
tap('themeToggle');
check('displayTheme','dusk');
tap('themeToggle');
check('displayTheme','night');
tap('themeToggle');
ids.notes.value='Unsaved display test';
ids.firstDrive.value='42';
tap('themeToggle');
assert.equal(ids.notes.value,'Unsaved display test');
assert.equal(ids.firstDrive.value,'42');
run('state=simulationDay();render()');
check('displayTheme','dusk');
check('localStorage.getItem(DISPLAY_STORE)','dusk');
for(const tab of ['overview','dispatch','customer','settings']){
  run('selectedTab='+JSON.stringify(tab)+';render()');
  assert.match(ids.checkpoints.innerHTML,/Wake Up/);
  assert.match(ids.checkpoints.innerHTML,/Arrive Home/);
assert.match(ids.checkpoints.innerHTML,/Leave Garage/);
  assert.equal(ids.themeToggle.textContent,'◐ Dusk');
}
run('change("Checkpoint display test",()=>state.checkpoints["Wake Up"]=430)');
tap('undo');
check('displayTheme','dusk');
console.log('Three read-only daily displays on Overview follow manifest timing and ignore legacy logs; Leave Garage counts backward from the first pickup using the early target and drive estimate. All three themes cycle and persist separately while unsaved fields and navigation are preserved.');

run(`
  state=simulationDay();state.serviceDate=localServiceDate();state.clockMode='device';selectedTab='dispatch';
  deviceTime=()=>'14:00';state.trips=state.trips.slice(0,2);
  Object.assign(state.settings,{planningModel:null,firstDrive:20,garagePrep:7,commute:8});
  Object.assign(state.trips[0],{status:6,outcome:'Completed',actual:{Finished:790}});
  Object.assign(state.trips[1],{scheduled:900,drive:30,reposition:15,combinedApproach:null});
  state.selected='F-002';render();
`);
function checkHome(time){
  assert.equal(ids.mHome.textContent,time);
  assert.ok(ids.checkpoints.innerHTML.includes('Arrive Home · Estimated '+time+'"'));
}
checkHome('4:02 PM');
run('stepMenu(selected())');ids.correctionCancelRun.onclick({detail:1,stopPropagation(){}});run("requestRunOutcome(selected(),'Canceled by Office',true)");tap('confirmCancelRun');
checkHome('2:35 PM');
assert.equal(ids.mRemaining.textContent,0);
assert.doesNotMatch(ids.roster.innerHTML,/F-002/);check('state.cancellationArchive[0].outcome','Canceled by Office');
run("selectedTab='overview';deviceTime=()=>'14:05';render()");
checkHome('2:35 PM');
run('state=loadRouteScenario(JSON.parse(localStorage.getItem(STORE)));render()');
checkHome('2:35 PM');
tap('undo');
checkHome('4:02 PM');

run(`
  deviceTime=()=>'14:55';
  Object.assign(state.settings,{planningModel:'town-estimate-v1',garageTown:'Bay Shore'});
  Object.assign(state.trips[1],{status:2,actual:{'Arrived at Pickup':890},
    pickupArea:'Bay Shore Public Library, Bay Shore, NY',dropArea:'Public Library, Riverhead, NY'});
  state.selected='F-002';render();
`);
assert.match(ids.customerMain.innerHTML,/Cancel Run/);
const beforeCancelMenu=run('JSON.stringify(state)');
ids.customerCancelRun.onclick({detail:0,stopPropagation(){}});
assert.match(ids.modalRoot.innerHTML,/Canceled by Office[\s\S]*Canceled by Customer[\s\S]*Canceled at Door[\s\S]*No Show/);
assert.match(ids.modalRoot.innerHTML,/data-cancel-outcome="Canceled by Office"/);
check('JSON.stringify(state)',beforeCancelMenu);
check("cancelOutcomeAllowed(selected(),'No Show')",true);
check("cancelOutcomeAllowed(selected(),'Canceled in Advance')",false);
run("requestRunOutcome(selected(),'No Show')");tap('confirmCancelRun');
const fromFinalPickup=run("fmt(895+townPlanningLeg(state.trips[1].pickupArea,'Bay Shore').minutes+15)");
checkHome(fromFinalPickup);
tap('undo');
run('stepMenu(state.trips[1])');ids.correctionCancelRun.onclick({detail:1,stopPropagation(){}});run("requestRunOutcome(selected(),'Canceled at Door',true)");tap('confirmCancelRun');
checkHome(fromFinalPickup);
run(`
  state.trips[0].actual.Finished=905;
  state.trips[0].dropArea='Public Library, Patchogue, NY';render();
`);
checkHome(run("fmt(905+townPlanningLeg(state.trips[0].dropArea,'Bay Shore').minutes+15)"));
run("state.trips[1].outcome='Canceled in Advance';state.trips[1].actual={'Canceled in Advance':780};render()");
checkHome(run("fmt(905+townPlanningLeg(state.trips[0].dropArea,'Bay Shore').minutes+15)"));
console.log('Arrival home recalculates in both Overview displays after final advance cancellations, at-door cancellations and no-shows, follows the last reached stop, and survives clock ticks, reload and Undo.');

context.ManifestImport=require('./assets/manifest-core.js');
{
  const prior=run('deep(state)');
  context.savedBeforeClippedUI=prior;
  run(`state=simulationDay();state.serviceDate='2099-12-21';state.shift={start:null,end:null};selectedTab='dispatch';
    const sample={riderName:'MORGAN SAMPLE',who:'Morgan',scheduled:540,scheduledDrop:600,pickupArea:'101 Public Road, Alpha, NY 11701',dropArea:'202 Test Road, Beta, NY 11702',kind:'Outbound'};
    state.trips=[ManifestImport.newTrip({...sample,riderName:'No',who:'No'},'F-001'),ManifestImport.newTrip(sample,'F-002')];
    state.trips[1].phone='+15555550123';state.trips[1].notes='Keep this note';state.selected='F-001';render()`);
  assert.equal(ids.reviewClippedDuplicate.hidden,false);
  assert.match(ids.roster.innerHTML,/class="run-facts"[\s\S]*Scheduled pickup[\s\S]*Run mileage[\s\S]*Est. drive time/i);
  const beforeReview=run('JSON.stringify(state)');
  tap('reviewClippedDuplicate');
  assert.match(ids.modalRoot.innerHTML,/Possible duplicate:[\s\S]*F-001[\s\S]*Keep:[\s\S]*F-002/);
  check('JSON.stringify(state)',beforeReview);
  tap('confirmClippedDuplicate');
  check('state.trips.length',1);
  check('state.trips[0].id','F-002');
  check('state.trips[0].phone','+15555550123');
  check('state.trips[0].notes','Keep this note');
  check('state.selected','F-002');
  assert.equal(ids.reviewClippedDuplicate.hidden,true);
  tap('undo');
  check('state.trips.length',2);
  run('state=loadRouteScenario(savedBeforeClippedUI);render()');
  console.log('Reviewed clipped-header removal leaves the named run, contact information and notes intact; Undo restores the original manifest.');
}

run(`
  state=simulationDay();state.serviceDate=localServiceDate();state.clockMode='device';selectedTab='customer';
  deviceTime=()=>'14:00';state.trips=state.trips.slice(0,3);state.selected='F-002';
  Object.assign(state.settings,{planningModel:null,firstDrive:20,garagePrep:7,commute:8});
  Object.assign(state.trips[0],{status:6,outcome:'Completed',actual:{Finished:790}});
  const outbound=state.trips[1],back=state.trips[2];
  Object.assign(outbound,{riderName:'Riley Sample',kind:'Outbound',scheduled:900,status:1,actual:{'En Route to Pickup':831}});
  Object.assign(back,{riderName:'Riley Sample',kind:'Return',scheduled:960,pickupArea:outbound.dropArea,dropArea:outbound.pickupArea});
  render();
`);
ids.customerCancelRun.onclick({detail:1,stopPropagation(){}});run("requestRunOutcome(selected(),'Canceled by Customer')");
assert.match(ids.modalRoot.innerHTML,/Cancel the return run too/);
tap('confirmCancelRun');
check('state.trips[1].outcome','Canceled by Customer');
check('state.trips[2].outcome',null);
assert.equal(ids.mRemaining.textContent,1);
tap('undo');
ids.customerCancelRun.onclick({detail:1,stopPropagation(){}});run("requestRunOutcome(selected(),'Canceled by Customer')");
tap('confirmCancelBoth');
check('state.cancellationArchive[0].outcome','Canceled by Customer');
assert.equal(ids.mRemaining.textContent,0);
checkHome('2:35 PM');
tap('undo');
assert.equal(ids.mRemaining.textContent,2);
run("state.trips[2].riderName='Riley Other';render()");
ids.customerCancelRun.onclick({detail:1,stopPropagation(){}});run("requestRunOutcome(selected(),'Canceled by Customer')");
assert.doesNotMatch(ids.modalRoot.innerHTML,/Cancel the return run too/);
run("closeModal();state.trips[1].riderName=state.trips[2].riderName='Riley';render()");
ids.customerCancelRun.onclick({detail:1,stopPropagation(){}});run("requestRunOutcome(selected(),'Canceled by Customer')");
assert.doesNotMatch(ids.modalRoot.innerHTML,/Cancel the return run too/);
run('closeModal()');

// Office cancellation after departure is an attempted run, not a completed trip.
run(`state=simulationDay();state.serviceDate=localServiceDate();state.clockMode='device';deviceTime=()=>'14:00';
  state.trips=state.trips.slice(0,3);state.selected='F-001';state.shift.start=420;
  Object.assign(state.trips[0],{status:1,actual:{'En Route to Pickup':825},notes:'Entrance note',repositionMiles:8});
  render()`);
const beforeOfficeAttempt=run('JSON.stringify(state)');
run("requestRunOutcome(selected(),'Canceled by Office')");
ids.cancelActualMiles.value='3.5';tap('confirmCancelRun');
check('state.trips.length',2);check('state.cancellationArchive[0].outcome','Canceled by Office');
check("state.cancellationArchive[0].actual['En Route to Pickup']",825);
check("state.cancellationArchive[0].actual['Canceled by Office']",840);
check('state.cancellationArchive[0].actualCancellationMiles',3.5);
check('state.cancellationArchive[0].notes','Entrance note');
check('state.shift.start',420);check('revenue().done',0);
assert.doesNotMatch(ids.roster.innerHTML,/F-001/);
check('dayReport([...state.trips,...archivedCancellations().filter(initiatedRun)]).canceled',1);
run('state=loadRouteScenario(JSON.parse(localStorage.getItem(STORE)));render()');
check('state.cancellationArchive[0].actualCancellationMiles',3.5);
tap('undo');check('JSON.stringify(state)',beforeOfficeAttempt);
run("state.trips[0].status=0;state.trips[0].actual={};render();requestRunOutcome(selected(),'Canceled by Customer')");
tap('confirmCancelRun');check('state.trips.length',2);
check('state.cancellationArchive[0].outcome','Canceled by Customer');
check('initiatedRun(state.cancellationArchive[0])',false);
check('dayReport([...state.trips,...archivedCancellations().filter(initiatedRun)]).canceled',0);
tap('undo');
run("state.trips[0].status=2;state.trips[0].actual={'En Route to Pickup':810,'Arrived at Pickup':828};render();requestRunOutcome(selected(),'Canceled by Office')");
ids.cancelActualMiles.value='4';tap('confirmCancelRun');
check("approachOrigins().get('F-002')",'F-001:pickup');
check("lastLoggedStop(routeOrder()).origin",'F-001:pickup');
check("state.cancellationArchive[0].actual['Arrived at Pickup']",828);
tap('undo');
console.log('Cancellation policy passes unstarted removal, attempted office archive, real mileage, arrival anchor, unchanged shift, counts, reload and Undo.');

check('cockpitTown({pickupArea:"100 Sample Road, Shirley, NY 11967"},"pickup")','Shirley');
check('cockpitTown({dropArea:"100 Sample Road, Lake Success, NY 11042"},"drop")','Lake Success');
check('cockpitTown({pickupArea:"100 Stony Brook Road, Unit 1, Shirley, NY 11967"},"pickup")','Shirley');
check('cockpitTown({dropArea:"100 Sample Road, Huntington Station NY 11746"},"drop")','Huntington Station');
check('cockpitTown({pickupArea:"Public test pickup"},"pickup")','Town not set');
check('cockpitTown({pickupTown:"Bay Shore",pickupArea:"Address not supplied"},"pickup")','Bay Shore');
assert.equal(run('cockpitTownLabel({dropTown:"<Example>"},"drop")').includes('&lt;Example&gt;'),true);
run('state=simulationDay();render()');
assert.match(ids.roster.innerHTML,/Pickup town: Coram/);
assert.match(ids.roster.innerHTML,/Drop-off town: Central Islip/);
assert.match(ids.activePanel.innerHTML,/Pickup town: Coram/);
assert.match(ids.activePanel.innerHTML,/Drop-off town: Central Islip/);
console.log('Cockpit town labels use address localities or explicit town fields, escape text, and appear above pickup/drop-off times.');

run(`function gapDay(){
  state=simulationDay();state.clock=600;state.forecastClock=600;
  state.trips=state.trips.slice(0,2);
  state.trips[0].status=6;state.trips[0].actual={'Arrived at Drop-Off':595,Finished:600};
  state.trips[1].scheduled=690;state.trips[1].reposition=20;
  return state;
}
function testGap(){const clock=forecastTime();return availableGap(state.trips[1],project(clock),clock)}
gapDay();render()`);
check('testGap().minutes',60);
check('testGap().leaveBy',660);
check('testGap().drive',20);
check('testGap().projected',false);
assert.match(ids.roster.innerHTML,/Available time: 60 min/);
assert.match(ids.roster.innerHTML,/Leave by 11:00 AM/);
assert.ok(ids.roster.innerHTML.indexOf('class="gap-row"')<ids.roster.innerHTML.indexOf('data-trip="F-002"'));
check('state.trips.length',2);
check('state.events.length',0);
const gapRevenue=run('revenue().total');
run('render()');check('revenue().total',gapRevenue);
run('state.clock=614;state.forecastClock=614;render()');
check('testGap().minutes',46);
run('state.clock=615;state.forecastClock=615;render()');
check('testGap()',null);
assert.doesNotMatch(ids.roster.innerHTML,/class="gap-row"/);
run('gapDay();state.trips[1].scheduled=675');check('testGap()',null);
run('state.trips[1].scheduled=676');check('testGap().minutes',46);
run('gapDay();state.trips[1].status=1');check('testGap()',null);
run('gapDay();state.trips[1].outcome="Canceled in Advance"');check('testGap()',null);
run('gapDay();state.trips[1].pickupArea=state.trips[0].dropArea');
check('testGap().drive',0);check('testGap().minutes',80);
run(`gapDay();state.trips[1].scheduled=750;state.trips[0].status=4;
state.trips[0].drive=30;state.trips[0].actual={'On Board':590,'En Route to Drop-Off':600}`);
check('testGap().minutes',90);check('testGap().projected',true);
run('state.trips[0].status=5;state.trips[0].actual["Arrived at Drop-Off"]=635');
check('testGap().minutes',85);check('testGap().handoff',true);
run('state.trips[0].status=6;state.trips[0].actual.Finished=640');
check('testGap().minutes',80);check('testGap().projected',false);
run(`gapDay();const third=deep(state.trips[1]);third.id='F-003';
state.trips.push(third)`);check('testGap().minutes',60);
run(`state.trips[1].outcome='Canceled in Advance';
state.trips[2].scheduled=750;const clock=forecastTime();
var gapAfterCancel=availableGap(state.trips[2],project(clock),clock)`);
check('gapAfterCancel.previous','F-001');check('gapAfterCancel.minutes',120);
run('gapDay();render();change("Test later finish",()=>state.trips[0].actual.Finished=620)');
check('testGap()',null);tap('undo');check('testGap().minutes',60);
run('rosterFilter="Pending";render()');assert.match(ids.roster.innerHTML,/Available time: 60 min/);
run(`{
  state=simulationDay();state.clockMode='device';state.serviceDate=localServiceDate();
  state.trips=state.trips.slice(0,2);
  const [previous,next]=state.trips;
  Object.assign(previous,{scheduled:480,drive:null,driveMiles:17.5,actual:{},status:0});
  Object.assign(next,{scheduled:600,reposition:15,combinedApproach:null,actual:{},status:0});
  rosterFilter='All';deviceTime=()=>'03:16';render();
}`);
check('testGap().minutes',63);
assert.match(ids.roster.innerHTML,/Available time: 63 min[\s\S]*Drive to next pickup: 15 min[\s\S]*Leave by 9:35 AM/);
run(`Object.assign(state.trips[0],{status:6,outcome:'Completed',actual:{Finished:512}});
  deviceTime=()=>'08:49';render();`);
check('testGap().minutes',46);
assert.equal(ids.betweenRuns.hidden,true);
assert.match(ids.roster.innerHTML,/Available time: 46 min/);
run('rosterFilter="Active";render()');
assert.equal(ids.betweenRuns.hidden,false);
assert.match(ids.betweenRuns.innerHTML,/Available time: 46 min/);
run('rosterFilter="All";deviceTime=()=>"08:50"');
onInterval();
check('testGap()',null);
assert.doesNotMatch(ids.roster.innerHTML,/class="gap-row"/);
assert.match(ids.betweenRuns.innerHTML,/45 min available before the drive/);
run("state.trips[1].status=1;state.trips[1].actual={'En Route to Pickup':530};render()");
assert.equal(ids.betweenRuns.hidden,true);
run('gapDay();state.trips[1].scheduled=1020;state.trips[1].reposition=10;state.clock=865;state.forecastClock=865;render()');
assert.match(ids.roster.innerHTML,/Scheduled pickup <strong>5:00 PM<\/strong>[^]*?class="pickup-leave-by" title="Target arrival 4:50 PM"><span>Leave by<\/span><strong>4:40 PM/);
check('testGap().leaveBy',1000);
run('state.clock=990;state.forecastClock=990;render()');
assert.doesNotMatch(ids.roster.innerHTML,/class="gap-row"/);
assert.match(ids.roster.innerHTML,/Leave by<\/span><strong>4:40 PM/);
run('state.trips[1].earlyArrivalOverride=15;render()');
assert.match(ids.roster.innerHTML,/Target arrival 4:45 PM"><span>Leave by<\/span><strong>4:35 PM/);
run(`state.trips[1].earlyArrivalOverride=10;state.trips[0].status=4;state.trips[0].drive=20;
  state.trips[0].actual={'On Board':982,'En Route to Drop-Off':989};render()`);
assert.match(ids.roster.innerHTML,/pickup-leave-by" data-target="missed"[^]*?4:40 PM[^]*?Early target out of reach/);
run('state.trips[1].status=1;render()');
assert.doesNotMatch(ids.roster.innerHTML,/class="pickup-leave-by"/);
run(`gapDay();const duplicate=deep(state.trips[1]);duplicate.id='F-003';
  state.trips.push(duplicate);render()`);
assert.doesNotMatch(ids.roster.innerHTML,/Order pending/);
assert.match(ids.roster.innerHTML,/class="pickup-leave-by"/);
run('rosterFilter="All";state=simulationDay();render()');
console.log('Yellow gap bars preserve the early-arrival buffer, subtract connecting drive, shrink with time, follow actual Finish Run and estimates, and handle 45-minute boundaries, same stops, cancellation, conflicts and Undo without changing trips or revenue.');

const copiedDrafts=[];
const openedApps=[];
context.navigator={
  userAgent:'Mozilla/5.0 (iPad)',
  clipboard:{writeText:async text=>{copiedDrafts.push(text);}},
};
context.window={open:(...args)=>{openedApps.push(args);}};
run('state=simulationDay();state.clockMode="device";Object.assign(state.trips[0],{who:"José Rivera",pickupArea:"Public library – North & West entrance, Huntington, NY",scheduled:500,reposition:15,drive:20});state.selected="F-001";deviceTime=()=>"07:50";render();');
const tenMinuteMessage="Hi, it's Anthony from ADS. I just wanted to let you know I'm on my way. I'm approximately ten minutes out. I'll see you soon.";
const templates={
  '10':tenMinuteMessage,
  early:"Hi, it's Anthony from ADS. I'm running a little early for your pickup. If you're ready, I can pick you up a bit sooner. Just let me know what works for you.",
  curb:"Hi, it's Anthony from ADS. I'm outside for your pickup. Come on out when you're ready. I'll see you in a moment.",
  late:"Hi, it's Anthony from ADS. I'm running a little behind for your pickup. Thanks for your patience. I'll be there as soon as I can."
};
tap('macro10');
assert.equal(ids.messagePreview.value,tenMinuteMessage);
assert.equal(ids.copyRecipient.disabled,true);
ids.notes.value='Unsaved test note';
tap('messageEs');
assert.match(ids.messagePreview.value,/Hola, soy Anthony de ADS/);
assert.match(ids.messagePreview.value,/unos diez minutos/);
check('JSON.parse(localStorage.getItem(STORE)).trips[0].messageLanguage','es');
assert.equal(ids.notes.value,'Unsaved test note');
const spanishTen=ids.messagePreview.value;
run('deviceTime=()=>"07:51"');
onInterval();
assert.equal(ids.messagePreview.value,spanishTen);
assert.equal(ids.notes.value,'Unsaved test note');
tap('macroEarly');
assert.match(ids.messagePreview.value,/un poco antes/);
tap('macroCurb');
assert.match(ids.messagePreview.value,/Ya estoy afuera/);
tap('messageEn');
assert.equal(ids.messagePreview.value,templates.curb);
tap('macroConfirm');
assert.match(ids.messagePreview.value,/8:20 AM/);
assert.match(ids.messagePreview.value,/Public library – North & West entrance/);
tap('macroLate');
assert.equal(ids.messagePreview.value,templates.late);
for(const type of ['10','early','curb','late']){
  for(let status=0;status<=6;status++){
    context.statusUnderTest=status;
    run('selected().status=statusUnderTest;selected().outcome=statusUnderTest===6?"Completed":null;selected().drive=null;selected().driveMiles=null;selected().actual={};render()');
    assert.equal(run('messageFor(selected(),'+JSON.stringify(type)+',"en")'),templates[type]);
    const spanish=run('messageFor(selected(),'+JSON.stringify(type)+',"es")');
    assert.match(spanish,/Hola, soy Anthony de ADS/);
    assert.doesNotMatch(spanish,/estimación|confirmaré/);
  }
}
tap('macro10');
assert.equal(ids.messagePreview.value,tenMinuteMessage);
assert.doesNotMatch(ids.messageContext.textContent,/estimate|confirmation/i);
ids.phone.value='(631) 555-0123';
tap('savePhone');
check('selected().phone','+16315550123');
assert.match(ids.messageRecipient.textContent,/\+16315550123/);
assert.equal(ids.copyRecipient.disabled,false);
check('messagePhone("6315550123")','+16315550123');
check('messagePhone("+34 612 345 678")','+34612345678');
check('messagePhone("555")',null);
check('messagePhone("6315550123?body=oops")',null);
check('messagePhone("+11111111111")',null);
run('Object.assign(state.trips[0],{status:4,outcome:null,actual:{"On Board":470,"En Route to Drop-Off":471}});state.selected="F-002";deviceTime=()=>"09:00";render();');
tap('macro10');
assert.equal(ids.messagePreview.value,tenMinuteMessage);
tap('messageEs');
assert.equal(ids.messagePreview.value,spanishTen);
run('state.selected=null;state.trips.forEach(t=>t.outcome="Completed");render()');
assert.equal(ids.messagePreview.value,'');
assert.equal(ids.copyMessage.disabled,true);
assert.equal(ids.copyRecipient.disabled,true);
// Regression: the current ride is still a predecessor before the passenger boards.
run(`{
 state=simulationDay();state.clockMode='device';state.trips=state.trips.slice(0,3);
 const [ride,next,returnTrip]=state.trips;
 Object.assign(ride,{scheduled:720,scheduledDrop:752,drive:35,reposition:15,combinedApproach:null,status:1,actual:{'En Route to Pickup':788},pickupArea:'Library area, Stony Brook, NY',dropArea:'Library area, Shirley, NY'});
 Object.assign(next,{scheduled:810,scheduledDrop:855,drive:30,reposition:60,combinedApproach:null,status:0,actual:{},pickupArea:'Station area, Bay Shore, NY',dropArea:'Station area, Hicksville, NY'});
 Object.assign(returnTrip,{scheduled:900,scheduledDrop:920,drive:30,reposition:99,combinedApproach:null,status:0,actual:{},pickupArea:next.dropArea,dropArea:next.pickupArea});
 state.selected=next.id;deviceTime=()=>'13:08';render();
}`);
check('project()["F-001"].drop',845);check('project()["F-002"].pickup',905);check('project()["F-002"].drop',942);
check('project()["F-003"].pickup',942);check('project()["F-003"].drop',979);
assert.match(ids.roster.innerHTML,/Estimated Pickup Time · 3:05 PM/);
assert.match(ids.roster.innerHTML,/Estimated Drop-Off Time · 3:42 PM/);
assert.match(ids.customerMain.innerHTML,/live-time">3:05 PM/);
assert.match(ids.customerMain.innerHTML,/live-time">3:42 PM/);
assert.match(ids.activePanel.innerHTML,/Estimated Pickup Time · 3:05 PM/);
assert.doesNotMatch(ids.roster.innerHTML,/Leave now|If next/);
assert.doesNotMatch(ids.customerMain.innerHTML,/live-time">1:23 PM/);
run('deviceTime=()=>"13:18"');onInterval();
check('project()["F-002"].pickup',905);assert.match(ids.customerMain.innerHTML,/live-time">3:05 PM/);
run('state.selected="F-001";render()');advance(1); // Arrived at pickup.
run('deviceTime=()=>"13:25"');onInterval();check('project()["F-002"].pickup',907);
advance(1);check('state.trips[0].actual["On Board"]',805);check('project()["F-002"].pickup',900);
check('state.trips[0].actual["En Route to Drop-Off"]',805);
run('deviceTime=()=>"14:10"');advance(1);check('project()["F-002"].pickup',910);
run('deviceTime=()=>"14:20"');advance(1);check('project()["F-002"].pickup',920);
check('state.trips[1].scheduled',810);check('state.trips[1].scheduledDrop',855);
run('state.settings.planningModel="town-estimate-v1";modifyOutcome(state.trips[1],"Canceled in Advance")');
check('connectionTo(state.trips[2],"F-001").rough',true);
check('connectionTo(state.trips[2],"F-001").minutes>15',true);
tap('undo');check('state.trips[1].outcome',null);check('project()["F-002"].pickup',920);
run('state=simulationDay();state.settings.planningModel="town-estimate-v1";state.trips[0].driveMiles=10;state.trips[0].driveMilesEstimated=true;render()');
check('tripRevenue(state.trips[0]).source','Town-based loaded mileage estimate');
run('state=simulationDay();state.clockMode="device";state.serviceDate="2999-01-01";deviceTime=()=>"22:14";state.clock=420;render()');
check('previewingServiceDay()',true);check('currentTime()',446);
assert.match(ids.modeBadge.textContent,/DAY PREVIEW · 2999-01-01/);
assert.equal(ids.clockTop.textContent,'10:14 PM');
assert.equal(ids.planningClockTop.textContent,'Preview departure · 7:26 AM');
run('deviceTime=()=>"22:15"');onInterval();
assert.equal(ids.clockTop.textContent,'10:15 PM');
check('currentTime()',446);
run('deviceTime=()=>"22:14"');
run('state.serviceDate=localServiceDate();render()');check('previewingServiceDay()',false);check('currentTime()',1334);
assert.equal(ids.planningClockTop.hidden,true);
run('state=simulationDay();render()');
console.log('Main ETAs now include the en-route/at-pickup predecessor, loaded drive, handoff and next connection; propagate through same-location returns, tick with the clock, update on On Board/Finish, skip canceled runs and restore with Undo. Future service dates preview separately from tonight.');

// Future-day planning is anchored to the first pickup, even with a stale late-night saved clock.
run(`{
 state=simulationDay();state.clockMode='device';state.serviceDate='2999-01-01';state.clock=1350;
 state.settings.early=90;state.settings.firstDrive=24;
 state.trips=state.trips.slice(0,3);state.trips.forEach((t,i)=>Object.assign(t,{scheduled:[495,720,900][i],drive:10,reposition:0,combinedApproach:null,status:0,outcome:null,actual:{}}));
 deviceTime=()=>'22:30';render();
}`);
check('planningDeparture()',461);check('currentTime()',461);
check('project()["F-001"].pickup',485);check('project()["F-002"].pickup',705);check('project()["F-003"].pickup',885);
check('state.trips.every(t=>project()[t.id].pickup>=t.scheduled-15)',true);
assert.equal(ids.mVariance.textContent,'-10 min');
assert.match(ids.roster.innerHTML,/Estimated Pickup Time · 8:05 AM/);
assert.doesNotMatch(ids.roster.innerHTML,/Leave now|\+886 min|11:01 PM/);
run('state.selected="F-002";editTrip(selected())');
ids.eWho.value='R.T.';ids.eTime.value='12:00';ids.eEarly.value='30';
tap('saveTrip');check('state.trips[1].earlyArrivalOverride',30);check('project()["F-002"].pickup',690);
tap('undo');check('state.trips[1].earlyArrivalOverride',undefined);check('project()["F-002"].pickup',705);
run('Object.assign(state.trips[0],{status:2,actual:{"Arrived at Pickup":450}});render()');
check('project()["F-001"].pickup',450); // Actual early arrival is never rewritten by a planning limit.
run('state.trips[0].outcome="Canceled in Advance";state.trips[0].status=0;state.trips[0].actual={};render()');
check('firstDayTrip().id','F-002');check('pickupLeadMinutes(state.trips[1])',10);
run('state=simulationDay();state.clockMode="device";state.serviceDate=localServiceDate();deviceTime=()=>"10:00";render()');
check('project()["F-001"].pickup>state.trips[0].scheduled',true); // A genuine late start stays late.
run('const savedServiceDateFunction=localServiceDate;let testServiceDate="2998-12-31";localServiceDate=()=>testServiceDate;state.serviceDate="2999-01-01";state.clock=1350;deviceTime=()=>"07:26";render()');
check('currentTime()',446);assert.match(ids.modeBadge.textContent,/DAY PREVIEW/);
run('testServiceDate="2999-01-01"');onInterval();
assert.match(ids.modeBadge.textContent,/DEVICE TIME · AUTO/);
assert.equal(ids.dispatchServiceDay.textContent,'Today');
run("state=simulationDay();state.serviceDate='2026-12-07';testServiceDate='2026-12-06';render()");
assert.equal(ids.dispatchServiceDate.textContent,'Monday, December 7, 2026');
assert.equal(ids.dispatchServiceDate.attributes.datetime,'2026-12-07');
assert.equal(ids.dispatchServiceDay.textContent,'Tomorrow');
assert.equal(ids.dispatchDateMissing.hidden,true);
run("testServiceDate='2026-12-07'");onInterval();
assert.equal(ids.dispatchServiceDay.textContent,'Today');
run("testServiceDate='2026-12-08'");onInterval();
assert.equal(ids.dispatchServiceDay.textContent,'Past manifest');
assert.equal(ids.dispatchServiceDate.textContent,'Monday, December 7, 2026');
run("testServiceDate='2026-12-05'");onInterval();
assert.equal(ids.dispatchServiceDay.textContent,'Upcoming');
run("state.serviceDate='2026-02-30';render()");
assert.equal(ids.dispatchDateMissing.hidden,false);
assert.equal(ids.dispatchServiceDate.hidden,true);
assert.equal(ids.dispatchServiceDate.attributes.datetime,undefined);
assert.equal(ids.useTodayServiceDate.hidden,true);
run(`
  testServiceDate='2026-12-07';deviceTime=()=>'09:15';
  state=simulationDay();state.clockMode='device';state.serviceDate='2026-12-08';
  state.shift.start=430;state.selected='F-002';state.trips=state.trips.slice(0,2);
  Object.assign(state.trips[0],{scheduled:495,scheduledDrop:570,status:6,outcome:'Completed',
    actual:{'Arrived at Pickup':454,'Arrived at Drop-Off':454,Finished:454}});
  Object.assign(state.trips[1],{scheduled:570,scheduledDrop:630,status:1,
    actual:{'En Route to Pickup':454},reposition:12,combinedApproach:null,notes:'Use the main entrance.'});
  render();
`);
const originalManifest=run('JSON.stringify({trips:state.trips,shift:state.shift,selected:state.selected})');
const confirmCorrection=context.confirm;
context.confirm=()=>false;
tap('useTodayServiceDate');
check('state.serviceDate','2026-12-08');
context.confirm=confirmCorrection;
assert.equal(ids.useTodayServiceDate.hidden,false);
assert.match(ids.modeBadge.textContent,/DAY PREVIEW/);
tap('useTodayServiceDate');
check('state.serviceDate','2026-12-07');
assert.equal(ids.clockTop.textContent,'9:15 AM');
assert.match(ids.modeBadge.textContent,/DEVICE TIME · AUTO/);
assert.equal(ids.useTodayServiceDate.hidden,true);
check('project()["F-002"].pickup',null);
assert.match(ids.roster.innerHTML,/Pickup ETA expired · Update ETAs/);
check('JSON.stringify({trips:state.trips,shift:state.shift,selected:state.selected})',originalManifest);
check('JSON.parse(localStorage.getItem(STORE)).serviceDate','2026-12-07');
check('state.events.at(-1).time',555);
tap('undo');
check('state.serviceDate','2026-12-08');
check('JSON.stringify({trips:state.trips,shift:state.shift,selected:state.selected})',originalManifest);
console.log('An in-place manifest date correction restores the live clock, preserves runs, recorded progress and shift, and supports Cancel and Undo.');
run('localServiceDate=savedServiceDateFunction;state=simulationDay();render()');
console.log('A stale 10:30 PM clock cannot move a future service day into tonight: the first 8:15 pickup plans 8:05, later pickups cap at 15 minutes early, explicit trip exceptions and actuals are preserved, genuine late starts remain late, and date rollover refreshes the mode even at the same minute.');

// Four-tab relocation and row actions must preserve the underlying day.
assert.deepEqual([...markup.matchAll(/data-tab="([^"]+)"/g)].map(m=>m[1]),['overview','dispatch','customer','settings']);
const pageMarkup=id=>markup.split('<main id="'+id+'"')[1].split('</main>')[0];
assert.match(pageMarkup('overview'),/id="weatherBody"/);
assert.match(pageMarkup('overview'),/id="revenuePanel"/);
assert.match(pageMarkup('overview'),/id="checkpoints"/);
assert.doesNotMatch(pageMarkup('dispatch'),/id="weatherBody"|id="revenuePanel"|id="mProgress"/);
assert.match(markup,/<header class="top">[\s\S]*id="manifestDateLabel"[\s\S]*id="dispatchServiceDate"[\s\S]*<\/header>[\s\S]*<main id="dispatch"/);
const beforePrivacyTest=run('state');
context.beforePrivacyTest=beforePrivacyTest;
run(`
  state=simulationDay();selectedTab='dispatch';state.selected=state.trips[0].id;
  Object.assign(state.trips[0],{who:'María',riderName:'MARÍA Example'});
  Object.assign(state.trips[1],{who:'SAMPLE',riderName:'Sample, Anne-Marie E.'});
  render();
`);
assert.match(ids.roster.innerHTML,/class="name dispatch-rider-name">María<\/div>/);
assert.match(ids.roster.innerHTML,/class="name dispatch-rider-name">Anne-Marie<\/div>/);
assert.match(ids.roster.innerHTML,/class="name dispatch-rider-name">P\.C\.<\/div>/);
assert.doesNotMatch(ids.roster.innerHTML,/Example|Sample|Anne-Marie E\./);
assert.match(ids.roster.innerHTML,/data-trip="F-001"/);
assert.match(ids.customerMain.innerHTML,/F-001[\s\S]*MARÍA Example/);
check("runDisplayLabel(state.trips[0])",'Run 1');
check("dispatchFirstName({who:'Jordan Example'})",'Jordan');
check("dispatchFirstName({riderName:'Jordan Example, Jr.'})",'Jordan');
console.log('Dispatch shows first names, preserves supplied initials and original run numbers, and omits surnames from the manifest rows.');
run('state=beforePrivacyTest;render()');
assert.match(pageMarkup('settings'),/id="importData"/);
assert.match(pageMarkup('settings'),/id="saveSettings"/);
assert.match(pageMarkup('settings'),/SIMULATION CLOCK/);
assert.equal(new Set([...markup.matchAll(/id="([^"]+)"/g)].map(m=>m[1])).size,[...markup.matchAll(/id="([^"]+)"/g)].length);
run('state=simulationDay();selectedTab="dispatch";state.selected="F-003";render();dispatchStep("F-001",1)');
check('selectedTab','dispatch');check('selected().id','F-001');check('state.trips[0].status',1);
check('state.trips[0].actual["En Route to Pickup"]',420);
tap('undo');check('selected().id','F-003');check('state.trips[0].status',0);
run('dispatchStep("F-001",1);dispatchStep("F-001",1);state.clock=650;dispatchStep("F-001",1)');
check('state.trips[0].actual["On Board"]',650);
const lateFollowingPickup=run('project()["F-002"].pickup');
run('dispatchStep("F-001",-1)');check('state.trips[0].status',2);
check('state.trips[0].actual["On Board"]',undefined);
tap('undo');check('state.trips[0].actual["On Board"]',650);check('project()["F-002"].pickup',lateFollowingPickup);
run('dispatchStep("F-001",1);state.clock=710;dispatchStep("F-001",1)');
check('state.trips[0].outcome','Completed');check('state.handoff','F-002');
run('dispatchStep("F-002",1)');check('state.trips[1].status',1);check('state.handoff',null);
tap('undo');check('state.trips[1].status',0);check('state.handoff','F-002');
run('dispatchStep("F-001",-1)');check('state.trips[0].status',5);check('state.trips[0].outcome',null);check('state.trips[0].actual.Finished',undefined);
tap('undo');check('state.trips[0].outcome','Completed');check('state.trips[0].actual.Finished',710);check('state.handoff','F-002');
assert.match(ids.roster.innerHTML,/data-trip-back="F-001"/);assert.match(ids.roster.innerHTML,/data-trip-forward="F-001"/);
run('state=simulationDay();state.trips[0].scheduledDrop=540;render()');
assert.match(ids.customerMain.innerHTML,/scheduled-time">9:00 AM/);
assert.match(ids.customerMain.innerHTML,/live-time/);
const beforeNavigation=run('JSON.stringify(state)');
for(const tab of ['overview','dispatch','customer','settings']){run('selectedTab='+JSON.stringify(tab)+';render()');check('JSON.stringify(state)',beforeNavigation);}
console.log('Four-tab layout relocates summaries, imports and settings without duplicates; Dispatch arrows log one stage, preserve selection/history, reverse completed runs, restore handoffs with Undo, and share the customer forecast without changing schedules.');

run(`
 state=simulationDay();state.serviceDate=localServiceDate();state.clockMode='device';selectedTab='dispatch';
 deviceTime=()=>'09:45';
 state.trips=state.trips.slice(0,4);
 const [waiting,canceled,following,later]=state.trips;
 Object.assign(waiting,{who:'Fictional A',scheduled:600,status:2,actual:{'Arrived at Pickup':580},drive:20,
   pickupArea:'Public Library, Bay Shore, NY',dropArea:'Public Park, Islip, NY'});
 Object.assign(canceled,{outcome:'Canceled in Advance',scheduled:630,drive:90});
 Object.assign(following,{who:'Fictional B',scheduled:690,drive:20,reposition:15,combinedApproach:null,
   pickupArea:'Public Museum, Islip, NY',dropArea:'Public Station, Brentwood, NY'});
 Object.assign(later,{who:'Fictional C',scheduled:765,drive:20,reposition:15,combinedApproach:null,
   pickupArea:following.dropArea,dropArea:'Public Library, Central Islip, NY'});
 render();
`);
const dispatchRow=id=>ids.roster.innerHTML.split(' data-trip="'+id+'"')[1].split(' data-trip="')[0];
const routeOptionsFor=id=>{run('openAlternativeRoute(state.trips.find(t=>t.id==='+JSON.stringify(id)+'))');const body=ids.modalRoot.innerHTML;run('closeModal()');return body;};
assert.match(dispatchRow('F-003'),/data-route-options="F-003"/);
assert.doesNotMatch(dispatchRow('F-003'),/continuous-pickup/);
assert.doesNotMatch(dispatchRow('F-001'),/data-route-options/);
assert.doesNotMatch(dispatchRow('F-002'),/data-route-options/);
assert.match(routeOptionsFor('F-003'),/If driving straight through<strong>10:27 AM<\/strong><small>63 min early<\/small>/);
assert.match(dispatchRow('F-003'),/Scheduled pickup <strong>11:30 AM/);
assert.match(routeOptionsFor('F-004'),/If driving straight through<strong>10:54 AM<\/strong><small>111 min early<\/small>/);
assert.match(dispatchRow('F-004'),/Scheduled pickup <strong>12:45 PM/);
check('project()["F-003"].pickup',680);
check('project()["F-004"].pickup',755);
run("deviceTime=()=>'09:50'");
onInterval();
assert.match(routeOptionsFor('F-003'),/10:32 AM<\/strong><small>58 min early/);
assert.match(routeOptionsFor('F-004'),/10:59 AM<\/strong><small>106 min early/);
run('state.trips=[following,waiting,canceled,later];render()');
assert.match(routeOptionsFor('F-004'),/If driving straight through<strong>10:59 AM<\/strong>/,'The pickup already in progress is finished first');
run('state.trips=[waiting,canceled,following,later];following.drive=null;render()');
assert.match(routeOptionsFor('F-004'),/11:14 AM<\/strong><small>91 min early · Rough estimate/);
run('following.drive=20;following.scheduled=later.scheduled;render()');
assert.doesNotMatch(routeOptionsFor('F-003'),/If driving straight through<small>Confirm run order/);
assert.doesNotMatch(routeOptionsFor('F-004'),/If driving straight through<small>Confirm run order/);
run(`
 following.scheduled=690;waiting.status=4;waiting.actual['En Route to Drop-Off']=565;render();
`);
assert.match(routeOptionsFor('F-003'),/If driving straight through<small>Waiting on an earlier ETA/);
console.log('Dispatch shows the straight-through pickup time and minutes early on demand, alongside the Scheduled pickup box, includes each preceding run and boarding, updates with the clock, and handles uncertain timing or order.');

// A future-day preview with a real but sub-45-minute net window can improve a late pickup.
{
  run(`state=simulationDay();state.clockMode='device';state.serviceDate='2999-01-01';deviceTime=()=>'20:28';state.clock=1228;
    state.trips=state.trips.slice(0,6);state.trips.forEach((t,i)=>Object.assign(t,{who:'Example '+(i+1),scheduled:[540,630,735,840,870,990][i],scheduledDrop:null,drive:35,driveMilesEstimated:true,reposition:[24,35,15,35,41,15][i],combinedApproach:null,pickupArea:'Public pickup '+i+', Bay Shore, NY',dropArea:'Public park '+i+', Islip, NY',status:0,actual:{},outcome:null}));
    state.selected=state.trips[0].id;render()`);
  check('previewingServiceDay()',true);
  check('currentTime()',506);
  check('project()["F-005"].pickup',913);
  check('availableGap(state.trips[3],project(),forecastTime())',null); // Normal break-bar threshold stays 45 minutes.
  const before=run('JSON.stringify(state)');
  const possible=run('earlyPickupOpportunity(state.trips[4],project())');
  assert.ok(possible,'43-minute projected delay has a feasible early-pickup opportunity despite a shorter-than-45-minute gap');
  assert.equal(possible.prior.id,'F-004');
  assert.equal(possible.gap.minutes,28);
  assert.equal(possible.delay,43);
  assert.equal(possible.newDelay,15);
  assert.match(ids.pickupOutlook.innerHTML,/28 min available before F-004/);
  assert.match(ids.pickupOutlook.innerHTML,/15 min late \(instead of 43 min\)/);
  assert.match(ids.pickupOutlook.innerHTML,/data-review-aup="F-004"/);
  check('JSON.stringify(state)',before);
  // Evening device time is irrelevant to a next-day preview. Expired service-day gaps are not surfaced.
  run('state.serviceDate=localServiceDate();deviceTime=()=>"13:50";render()');
  check('earlyPickupOpportunity(state.trips[4],project())',null);
}

// Fictional schedule: a 40-minute earlier confirmed pickup prevents a later delay.
{
  run(`state=simulationDay();state.clock=720;state.forecastClock=720;state.trips=state.trips.slice(0,3);
    state.trips.forEach((t,i)=>Object.assign(t,{who:'Fictional '+(i+1),scheduled:[750,840,870][i],scheduledDrop:null,drive:[10,26,15][i],reposition:[5,15,25][i],combinedApproach:null,pickupArea:'Public pickup '+i+', Bay Shore, NY',dropArea:'Public park '+i+', Islip, NY',status:0,actual:{},outcome:null}));
    state.selected=state.trips[1].id;render()`);
  const before=run('JSON.stringify(state)');
  const normal=run('aupScenario(state.trips[1],"scheduled")[state.trips[2].id].pickup');
  const agreed=run('aupScenario(state.trips[1],"agreed",800)[state.trips[2].id].pickup');
  const immediate=run('aupScenario(state.trips[1],"immediate")[state.trips[2].id].pickup');
  assert.ok(normal>870 && agreed<=860 && immediate<=860,JSON.stringify({normal,agreed,immediate}));
  check('JSON.stringify(state)',before);
  check('earlyPickupOpportunity(state.trips[2],project()).prior.id','F-002');
  check('earlyPickupOpportunity(state.trips[2],project()).newDelay',0);
  assert.match(ids.pickupOutlook.innerHTML,/Possible early-pickup opportunity/);
  assert.match(ids.pickupOutlook.innerHTML,/data-review-aup="F-002"/);
  assert.match(ids.pickupOutlook.innerHTML,/Confirm readiness with rider/);
  // Expired or uncertain gaps must not create a suggestion.
  run('state.clock=810;state.forecastClock=810;render()');
  check('earlyPickupOpportunity(state.trips[2],project())',null);
  run('state=JSON.parse('+JSON.stringify(before)+');render()');
  const originalPlan=run('project()');
  context.unresolvedAupPlan=originalPlan;
  run('unresolvedAupPlan[state.trips[2].id].waitingForEta=true');
  check('earlyPickupOpportunity(state.trips[2],unresolvedAupPlan)',null);
  check('JSON.stringify(state)',before);
  run('openAlternativeRoute(state.trips[1])');
  assert.match(ids.modalRoot.innerHTML,/Office schedule/);
  assert.match(ids.modalRoot.innerHTML,/Earliest possible/);
  ids.aupTime.value='13:20';ids.aupTime.input();
  assert.match(ids.aupComparison.innerHTML,/AUP 1:20 PM/);
  assert.match(ids.aupComparison.innerHTML,/Projected home/);
  check('JSON.stringify(state)',before);
  ids.aupApply.onclick();
  check('state.trips[1].scheduled',840);
  check('effectivePickup(state.trips[1])',800);
  check('project()[state.trips[1].id].pickup',790);
  check('project()[state.trips[2].id].pickup',agreed);
  check('earlyPickupOpportunity(state.trips[2],project())',null);
  assert.doesNotMatch(ids.pickupOutlook.innerHTML,/Possible early-pickup opportunity/);
  assert.ok(run('project()[state.trips[1].id].drop')>=826,'Never depart before customer agreed time');
  assert.match(ids.roster.innerHTML,/Agreed pickup \(AUP\) <strong>1:20 PM/);
  check('Object.keys(state.trips[1].actual).length',0);
  run('state=loadRouteScenario(JSON.parse(JSON.stringify(state)));render()');
  check('effectivePickup(state.trips[1])',800);
  run('openAlternativeRoute(state.trips[1])');
  ids.aupClear.onclick();check('effectivePickup(state.trips[1])',840);
  tap('undo');check('effectivePickup(state.trips[1])',800);
  run('savePickupAgreement(state.trips[1],null)');check('effectivePickup(state.trips[1])',840);
  run('state.trips[1].status=4');
  check('savePickupAgreement(state.trips[1],800)',false);
}
console.log('AUP compares original, agreed and earliest selected pickup; later arrivals, gap, home, persistence, original office time, confirmation, clear, Undo and active-run safeguards pass.');

(async()=>{
  run('state=simulationDay();Object.assign(state.trips[0],{who:"Alex",phone:"+16315550123",messageLanguage:"es"});state.selected="F-001";render();');
  tap('macroCurb');
  await ids.copyMessage.onclick();
  assert.match(copiedDrafts.at(-1),/Hola, soy Anthony de ADS/);
  await ids.copyRecipient.onclick();
  assert.equal(copiedDrafts.at(-1),'+16315550123');

  run('state.trips[0].status=1;Object.assign(state.trips[1],{phone:"+16315550124",messageLanguage:"es"});state.selected="F-002";render();');
  const copyCard=container=>{
    const attribute=container.innerHTML.match(/data-copy-phone="([^"]+)"/);
    assert.ok(attribute);
    return container.click({target:{closest:()=>({dataset:{copyPhone:attribute[1]}})}});
  };
  await copyCard(ids.dispatchVerifiedPhone);
  assert.equal(copiedDrafts.at(-1),'+16315550123','Dispatch copies the active ride');
  await copyCard(ids.customerMain);
  assert.equal(copiedDrafts.at(-1),'+16315550124','Customer copies the viewed ride');
  const beforeCopy=run('JSON.stringify(state)');
  for(const [type,lastFour] of [['Home','0125'],['Cell','0126'],['Facility','0127']]){
    ids['phoneType'+type].value='(631) 555-'+lastFour;
    await ids['copyPhoneType'+type].onclick();
    assert.equal(copiedDrafts.at(-1),'+1631555'+lastFour);
  }
  assert.equal(run('JSON.stringify(state)'),beforeCopy,'Copying does not edit or save a contact');
  run('selected().phone="";render()');
  assert.doesNotMatch(ids.customerMain.innerHTML,/data-copy-phone/);
  run('selected().phone="+16315550124";render()');

  assert.equal(openedApps.length,0,'Contact testing opens no external app');
  assert.doesNotMatch(markup,/(?:href|id)="(?:sms:|tel:|openSms|openVoice|openMessagesWeb)/i);
  context.navigator.clipboard.writeText=async()=>{throw Error('Clipboard unavailable');};
  await ids.copyMessage.onclick();
  assert.match(ids.messageFeedback.textContent,/Select and copy/);
  assert.match(ids.messagePreview.value,/Hola, soy Anthony/);
  await ids.copyRecipient.onclick();
  assert.match(ids.messageFeedback.textContent,/Select and copy the recipient/);
  let selectedForCopy=false;
  ids.phoneTypeHome.select=()=>{selectedForCopy=true;};
  await ids.copyPhoneTypeHome.onclick();
  assert.equal(selectedForCopy,true,'When clipboard access fails the typed number can be copied manually');
  console.log('Verified phone cards and Home, Cell, and Facility fields copy the corresponding numbers. Clipboard fallback and courtesy messages work without messaging launches.');
  const weatherNow=Date.parse('2026-11-19T12:00:00Z');
  const weatherPeriods=[
    {startTime:'2026-11-19T07:00:00-05:00',endTime:'2026-11-19T08:00:00-05:00',temperature:40,temperatureUnit:'F',shortForecast:'Sunny',windSpeed:'3 mph',probabilityOfPrecipitation:{value:0}},
    {startTime:'2026-11-19T13:00:00-05:00',endTime:'2026-11-19T14:00:00-05:00',temperature:50,temperatureUnit:'F',shortForecast:'Rain and Fog',windSpeed:'25 to 35 mph',probabilityOfPrecipitation:{value:70}},
    {startTime:'2026-11-19T19:00:00-05:00',endTime:'2026-11-19T20:00:00-05:00',temperature:45,temperatureUnit:'F',shortForecast:'Cloudy',windSpeed:'5 mph',probabilityOfPrecipitation:{value:20}}
  ];
  context.weatherFixture=weatherPeriods;
  context.weatherTestNow=weatherNow;
  check('weatherParts(weatherTestNow).day','2026-11-19');
  check('weatherParts(weatherTestNow).hour',7);
  check('weatherF({temperature:0,temperatureUnit:"C"})',32);
  check('weatherSummary(weatherFixture,weatherTestNow).blocks.map(b=>b.text).join(",")','40–40°F,50–50°F,45–45°F');
  check('weatherSummary(weatherFixture,weatherTestNow).blocks[1].rain',70);
  check('weatherSummary(weatherFixture,weatherTestNow).warnings.length',3);
  const weatherCalls=[];
  context.fetch=async url=>{
    weatherCalls.push(url);
    return {ok:true,json:async()=>url.includes('/points/')?{properties:{forecastHourly:'https://api.weather.gov/gridpoints/OKX/59,47/forecast/hourly'}}:url.includes('/alerts/')?{features:[]}:{properties:{periods:weatherPeriods}}};
  };
  const dayBeforeWeather=run('JSON.stringify(state)');
  ids.notes.value='Unsaved weather test note';
  ids.firstDrive.value='42';
  await run('updateWeather(true)');
  assert.equal(weatherCalls.length,3);
  check('weatherData.periods.length',3);
  assert.match(ids.weatherBody.innerHTML,/Morning/);
  assert.match(ids.weatherBody.innerHTML,/Afternoon/);
  assert.match(ids.weatherBody.innerHTML,/Evening/);
  assert.match(ids.weatherAlerts.innerHTML,/No active NWS alerts/);
  check('JSON.stringify(state)',dayBeforeWeather);
  assert.equal(ids.notes.value,'Unsaved weather test note');
  assert.equal(ids.firstDrive.value,'42');
  check('JSON.parse(localStorage.getItem(WEATHER_STORE)).periods.length',3);
  await run('updateWeather()');assert.equal(weatherCalls.length,3);
  context.fetch=async()=>{throw Error('Offline');};
  await run('updateWeather(true)');
  check('weatherData.periods.length',3);
  assert.match(ids.weatherUpdated.textContent,/Refresh unavailable · Saved forecast/);
  check('JSON.stringify(state)',dayBeforeWeather);
  context.fetch=async url=>{
    if(url.includes('/alerts/'))throw Error('Alert service unavailable');
    return {ok:true,json:async()=>url.includes('/points/')?{properties:{forecastHourly:'https://api.weather.gov/gridpoints/OKX/59,47/forecast/hourly'}}:{properties:{periods:weatherPeriods}}};
  };
  await run('updateWeather(true)');
  check('weatherData.alerts',null);
  assert.match(ids.weatherAlerts.innerHTML,/Weather alert check unavailable/);
  assert.doesNotMatch(ids.weatherAlerts.innerHTML,/No active NWS alerts/);
  run('weatherData.fetchedAt=Date.now()-2*60*60*1000;renderWeather()');
  assert.match(ids.weatherUpdated.textContent,/Saved forecast · Stale/);
  run("weatherData.alerts=[{id:'test-one',event:'Test wind alert',headline:'Wind notice',expires:'2100-01-01T00:00:00Z'},{id:'test-two',event:'Test rain alert',headline:'Rain notice',expires:'2100-01-01T00:00:00Z'}];renderWeather()");
  const weatherAction=(action,key)=>ids.weatherAlerts.click({target:{closest:()=>({dataset:{weatherAction:action,weatherKey:key}})}});
  check('visibleWeatherKeys.length',2);
  assert.equal(ids.weatherAlerts.dataset.important,'true');
  assert.match(ids.weatherAlerts.innerHTML,/Clear all weather alerts/);
  weatherAction('dismiss',run('visibleWeatherKeys[0]'));
  check('visibleWeatherKeys.length',1);
  assert.doesNotMatch(ids.weatherAlerts.innerHTML,/Test wind alert/);
  assert.match(ids.weatherAlerts.innerHTML,/Test rain alert/);
  weatherAction('clear');
  check('visibleWeatherKeys.length',0);
  assert.equal(ids.weatherAlerts.dataset.important,'false');
  assert.match(ids.weatherAlerts.innerHTML,/Show dismissed \(2\)/);
  assert.doesNotMatch(ids.weatherAlerts.innerHTML,/No active NWS alerts/);
  assert.match(ids.weatherBody.innerHTML,/Morning/);
  run('weatherDismissals=null;renderWeather()');
  check('visibleWeatherKeys.length',0);
  run("weatherData.alerts[0].headline='Revised wind notice';renderWeather()");
  check('visibleWeatherKeys.length',1);
  assert.match(ids.weatherAlerts.innerHTML,/Revised wind notice/);
  assert.equal(ids.weatherAlerts.dataset.important,'true');
  weatherAction('restore');
  check('visibleWeatherKeys.length',2);
  weatherAction('clear');
  check('weatherDismissed(Date.now()+86400000).size',0);
  run('weatherDismissals=null;renderWeather()');
  check('visibleWeatherKeys.length',0);
  weatherAction('restore');
  check('visibleWeatherKeys.length',2);
  check('JSON.stringify(state)',dayBeforeWeather);
  assert.equal(ids.notes.value,'Unsaved weather test note');
  console.log('Weather dismissal verifies individual and bulk controls, persistence on reload, changed warnings, restoration, next-day reset, forecast visibility and unchanged dispatch state.');
  console.log('Weather verifies New York period grouping, temperature conversion, rain/wind/fog cautions, source refresh, throttling, separate cache, offline/stale labels, partial alert failure and preservation of trip state and unsaved notes/settings.');

  require('node:child_process').execFileSync(process.execPath, ['verify-runtime.cjs'], { stdio: 'inherit' });
  require('node:child_process').execFileSync(process.execPath, ['verify-fuel.cjs'], { stdio: 'inherit' });
  require('node:child_process').execFileSync(process.execPath, ['verify-routing.cjs'], { stdio: 'inherit' });
  require('node:child_process').execFileSync(process.execPath, ['verify-manifest.cjs'], { stdio: 'inherit' });
  require('node:child_process').execFileSync(process.execPath, ['verify-manifest-ui.cjs'], { stdio: 'inherit' });
  require('node:child_process').execFileSync(process.execPath, ['--test','verify-contact-roster.cjs'], { stdio: 'inherit' });
  require('node:child_process').execFileSync(process.execPath, ['verify-pickup-reminder.cjs'], { stdio: 'inherit' });
  require('node:child_process').execFileSync(process.execPath, ['verify-address-reports.cjs'], { stdio: 'inherit' });
  require('node:child_process').execFileSync(process.execPath, ['verify-pickup-guidance.cjs'], { stdio: 'inherit' });
  require('node:child_process').execFileSync(process.execPath, ['--test','verify-live-priorities.cjs'], { stdio: 'inherit' });
})().catch(error=>{console.error(error);process.exitCode=1;});

