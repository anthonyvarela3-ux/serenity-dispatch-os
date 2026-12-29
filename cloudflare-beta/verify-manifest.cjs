const assert=require('node:assert/strict'),M=require('./assets/manifest-core.js');
const text=`ASSIGNED TODAY
TAYLOR EXAMPLE Tomorrow
PU: 08:15 AM
Public Library, Patchogue, NY 11772
DO: 09:30 AM
Public Station, Huntington, NY 11743
JORDAN SAMPLE
PU: 10:00 AM
Public Station, Huntington, NY 11743
DO: 10:45 AM
Public Library, Commack, NY 11725
TAYLOR EXAMPLE
PU: 02:00 PM
Public Station, Huntington, NY 11743
DO: 02:35 PM
Public Library, Patchogue, NY 11772`;
const {rows,warnings}=M.parse(text);
assert.equal(rows.length,3);assert.equal(warnings.length,0);
assert.equal(rows[0].who,'Taylor');assert.equal(rows[0].scheduled,495);assert.equal(rows[0].scheduledDrop,570);
assert.equal(rows[2].kind,'Return');assert.equal(rows[2].scheduled,840);
assert.ok(rows.every(r=>M.validate(r).length===0));
assert.equal(M.time('12:00 AM'),0);assert.equal(M.time('12:00 PM'),720);assert.equal(M.time('13:00 PM'),null);
assert.equal(M.time('10:99 AM'),null);assert.equal(M.time('10:00'),null);
assert.equal(M.parse('unreadable').rows.length,0);
assert.ok(M.validate(M.parse('ALEX EXAMPLE\nPU: 08:15 AM\nMissing drop').rows[0]).includes('pickup address'));
assert.equal(M.deduplicate([...rows,...rows]).length,3,'Overlapping screenshots do not duplicate runs');
const trips=rows.map((row,i)=>M.newTrip(row,'F-00'+(i+1)));
trips[0].status=6;trips[0].actual={Finished:570};trips[0].fare=85;trips[0].notes='Saved door';
trips[1].status=3;trips[1].actual={'Arrived at Pickup':610,'On Board':620};trips[1].phone='+15555550123';
trips[2].reposition=25;trips[2].notes='Verified entrance';trips[2].phone='+15555550124';trips[2].fare=90;
const day={serviceDate:'2026-11-20',trips,selected:'F-002',tripSeq:3,shift:{start:420,end:null},settings:{garageAddress:'Public station'},events:[{label:'On Board',time:620}],clock:625};
const snapshot=JSON.stringify(day),newRow={...rows[1],riderName:'CASEY EXAMPLE',who:'Casey',scheduled:780};
const entries=[{row:{...rows[0],scheduled:600},target:'F-001'},{row:{...rows[1],pickupArea:'Changed address, NY'},target:'F-002'},
 {row:newRow,target:'new'},{row:{...rows[2],scheduled:900},target:'F-003'}];
const result=M.merge(day,entries,650);
assert.equal(JSON.stringify(day),snapshot,'Review/apply calculation never mutates saved state');
assert.deepEqual(result.day.trips.find(t=>t.id==='F-001'),day.trips[0],'Completed history and revenue remain exact');
assert.deepEqual(result.day.trips.find(t=>t.id==='F-002'),day.trips[1],'On-board ride, phone and timing remain exact');
assert.deepEqual(result.changes,{added:['F-004'],updated:['F-003'],preserved:['F-001','F-002']});
const changed=result.day.trips.find(t=>t.id==='F-003');
assert.equal(changed.scheduled,900);assert.equal(changed.phone,trips[2].phone);assert.equal(changed.fare,90);assert.equal(changed.notes,trips[2].notes);
assert.equal(changed.manifestRevisions[0].before.scheduled,840);assert.equal(changed.reposition,null);
assert.deepEqual(result.day.shift,day.shift);assert.deepEqual(result.day.settings,day.settings);assert.deepEqual(result.day.events,day.events);assert.equal(result.day.selected,'F-002');
const repeat=M.merge(result.day,entries,651);assert.equal(repeat.day.trips.length,4);assert.equal(repeat.changes.added.length,0);
assert.equal(M.merge(day,[{row:newRow,target:'new'}],650).day.trips.length,4,'Partial screenshots never remove absent rows');
const missing=M.merge(day,[{row:rows[0],target:'F-001'}],650);assert.equal(missing.day.trips.length,3);
assert.equal(M.match(rows[0],trips).id,'F-001');assert.equal(M.match(rows[0],trips).locked,true);
assert.equal(M.match({...rows[2],scheduled:900},trips).id,'F-003');
assert.ok(M.match(rows[0],[...trips,{...trips[0],id:'F-009'}]).ambiguous);
assert.equal(M.match({...rows[0],riderName:'TAYLOR DIFFERENT'},trips).id,undefined,'Different full names do not merge just because first names match');
assert.ok(!M.match({...rows[0],riderName:'TAYLOR DIFFERENT'},trips).ambiguous);
assert.throws(()=>M.merge(day,[{row:newRow,target:''}],650),/Choose/);
assert.throws(()=>M.merge(day,[{row:{...newRow,scheduled:null},target:'new'}],650),/pickup time/);
assert.throws(()=>M.merge(day,[{row:rows[2],target:'F-003'},{row:rows[2],target:'F-003'}],650),/Two screenshot rows/);
const cancelled=JSON.parse(snapshot);cancelled.trips[2].outcome='Canceled in Advance';
assert.equal(M.merge(cancelled,[{row:rows[2],target:'F-003'}],650).day.trips.find(t=>t.id==='F-003').outcome,'Canceled in Advance');
const changedAddress=M.merge(day,[{row:{...rows[2],dropArea:'Other Library, Bay Shore, NY'},target:'F-003'}],650).day.trips.find(t=>t.id==='F-003');
assert.equal(changedAddress.driveMiles,null);
const unusual=JSON.parse(snapshot);unusual.trips[0].status=0;unusual.trips[0].actual={};
const retained=M.merge(unusual,[{row:newRow,target:'new'}],650).day.trips;
assert.deepEqual(retained.slice(0,2).map(t=>t.id),['F-001','F-002'],'An existing earlier pending row is not moved around recorded active progress');
console.log('Manifest parsing and merge pass OCR labels, times, same-location returns, duplicates, partial screenshots, explicit matching, ambiguous names, protected actuals/contacts/earnings, schedule revision audit, cancellation preservation and input validation.');

const incompleteRide={riderName:'Kai Lane',scheduled:900,scheduledDrop:911,
  pickupArea:'Bay Shore Public Library, Bay Shore, NY',dropArea:''};
const completedRide={...incompleteRide,dropArea:'Belmont Lake State Park, North Babylon, NY',
  kind:'Return',riderReference:'DEMO-001',status:6,outcome:'Completed',actual:{Finished:926},phone:'+16315550101'};
const pastDay={serviceDate:'2026-11-20',clockMode:'device',trips:[completedRide]};
const completed=M.completedRoutes(pastDay);
assert.equal(completed.length,1);
assert.equal(Object.hasOwn(completed[0],'phone'),false);
assert.deepEqual(M.historicalDrop(incompleteRide,'2026-12-07',completed),
  {dropArea:completedRide.dropArea,serviceDate:'2026-11-20',kind:'Return'});
assert.equal(M.historicalDrop({...incompleteRide,riderName:'K.L.',riderReference:'DEMO-001'},'2026-12-07',completed).dropArea,completedRide.dropArea);
for(const edits of [
  {riderName:'Kai'}, {riderName:'Kai Laine'}, {riderReference:'DEMO-002'},
  {pickupArea:incompleteRide.pickupArea+' Apt 4'}, {scheduled:901}, {scheduledDrop:912},
  {scheduledDrop:null}, {dropArea:'Public station, Islip, NY'},
])assert.equal(M.historicalDrop({...incompleteRide,...edits},'2026-12-07',completed),null);
assert.equal(M.historicalDrop(incompleteRide,'2026-11-20',completed),null);
assert.deepEqual(M.historicalDrop(incompleteRide,'2026-12-07',
  [...completed,{...completed[0],serviceDate:'2026-12-01',dropArea:'Public station, Islip, NY'}]),{conflict:true});
assert.deepEqual(M.historicalDrop(incompleteRide,'2026-12-07',
  [...completed,{...completed[0],riderReference:'DEMO-002'}]),{conflict:true});
assert.equal(M.completedRoutes({...pastDay,clockMode:'simulation'}).length,0);
assert.equal(M.completedRoutes({...pastDay,trips:[{...completedRide,outcome:'Canceled at Door'}]}).length,0);
assert.equal(M.completedRoutes({...pastDay,trips:[{...completedRide,actual:{}}]}).length,0);
assert.equal(M.completedRoutes({...pastDay,serviceDate:'2026-02-30'}).length,0);
console.log('Missing destinations use an exact earlier completed match; conflicts, simulation, cancellations and source addresses stay protected.');

// Fictional reproduction of two scrolling screenshots: seven source rows on
// each, six overlaps, first row of second page clipped, first page ends at DO.
const fictionalRuns=[
 ['ADA SAMPLE','08:00 AM','101 North Road, Alpha, NY 11701','09:00 AM','202 South Road, Beta, NY 11702'],
 ['BEA EXAMPLE','09:00 AM','303 East Road, Gamma, NY 11703','10:00 AM','404 West Road, Delta, NY 11704'],
 ['ADA SAMPLE','11:00 AM','202 South Road, Beta, NY 11702','11:14 AM','101 North Road, Alpha, NY 11701'],
 ['BEA EXAMPLE','11:30 AM','404 West Road, Delta, NY 11704','11:41 AM','303 East Road, Gamma, NY 11703'],
 ['CAL TEST','12:45 PM','505 Pine Road Apt 12, Epsilon, NY 11705','01:45 PM','606 Oak Road, Zeta, NY 11706'],
 ['DEE DEMO','01:45 PM','707 Elm Road, Eta, NY 11707','02:30 PM','808 Birch Road, Theta, NY 11708'],
 ['CAL TEST','03:15 PM','606 Oak Road, Zeta, NY 11706','03:23 PM','505 Pine Road Apt 12, Epsilon, NY 11705'],
 ['DEE DEMO','04:00 PM','808 Birch Road, Theta, NY 11708','04:12 PM','707 Elm Road, Eta, NY 11707'],
];
const header='ASSIGNED TOMORROW\nNo Vehicle Assigned\nSearch\n';
const card=([name,pu,from,doTime,to],clipped=false,cropped=false)=>
  [clipped?'':name+' Tomorrow','PU: '+pu,from,'DO: '+doTime,cropped?'':to].filter(Boolean).join('\n');
const page1=header+fictionalRuns.slice(0,7).map((r,i)=>card(r,false,i===6)).join('\n')+'\nwy';
const page2=header+fictionalRuns.slice(1).map((r,i)=>card(r,i===0)).join('\n')+'\nwy';
// OCR sometimes leaves the word "No" from the no-vehicle heading above a
// clipped card. Both orders and both header readings must produce eight rows.
const partialHeaderPage=header+'No\n'+fictionalRuns.slice(1).map((r,i)=>card(r,i===0)).join('\n')+'\nwy';
assert.equal(M.parse(partialHeaderPage).rows[0].riderName,'');
assert.ok(M.validate(M.parse(partialHeaderPage).rows[0]).includes('rider name'),'Unmatched clipped riders require review');
for(const pages of [[page1,page2],[page2,page1],[page1,partialHeaderPage],[partialHeaderPage,page1]]){
  const raw=pages.flatMap((text,i)=>M.parse(text).rows.map(r=>({...r,_screenshot:i})));
  assert.equal(raw.length,14);
  const merged=M.combineScreenshotRows(raw);
  assert.equal(merged.length,8,'Six overlaps resolve to eight distinct runs in either upload order');
  assert.ok(merged.every(row=>!M.validate(row).length&&!row._ocrConflicts));
  assert.deepEqual(merged.map(r=>r.riderName),fictionalRuns.map(r=>r[0]));
  assert.deepEqual(merged.map(r=>r.dropArea),fictionalRuns.map(r=>r[4]));
  assert.equal(merged[6].kind,'Return');
  assert.equal(merged[7].kind,'Return');
  const day={serviceDate:'2099-12-21',trips:raw.filter(r=>!M.validate(r).length).map((r,i)=>M.newTrip(r,'F-'+(i+1))),shift:{start:null,end:null},events:[],settings:{garageAddress:'Public garage'},tripSeq:30};
  const good=day.trips.find(t=>t.riderName==='ADA SAMPLE'&&t.scheduled===480);good.phone='+15555550123';good.notes='Saved entry';
  const repaired=M.replaceUnstarted(day,merged.map(row=>({row,target:'new'})),400,'2099-12-20');
  assert.equal(repaired.day.trips.length,8);
  assert.equal(repaired.day.trips.find(t=>t.id===good.id).phone,good.phone);
  assert.equal(repaired.day.trips.find(t=>t.id===good.id).notes,good.notes);
  assert.deepEqual(repaired.day.settings,day.settings);
  assert.throws(()=>M.replaceUnstarted({...day,shift:{start:400,end:null}},merged.map(row=>({row,target:'new'})),400,'2099-12-20'),/no recorded progress/);
  assert.throws(()=>M.replaceUnstarted(day,merged.map(row=>({row,target:'new'})),400,'2099-12-21'),/no recorded progress/);
  assert.throws(()=>M.replaceUnstarted({...day,trips:[{...day.trips[0],status:1}]},merged.map(row=>({row,target:'new'})),400,'2099-12-20'),/no recorded progress/);
}
const separate=M.combineScreenshotRows([
 {...M.parse(card(fictionalRuns[0])).rows[0],_screenshot:0},
 {...M.parse(card(fictionalRuns[0])).rows[0],riderName:'OTHER SAMPLE',_screenshot:1}
]);
assert.equal(separate.length,2,'Different passengers at the same time and stops remain separate');
console.log('Fictional seven-row scroll pages: 14 OCR rows, six overlaps, eight complete runs in either order. Future-day replacement preserves exact matched details and protects started trips.');


// Existing saved phantom header: exact route/time + named counterpart, future unstarted only.
const savedHeader=M.newTrip({...M.parse(card(fictionalRuns[1])).rows[0],riderName:'No',who:'No'},'F-099');
const savedNamed=M.newTrip(M.parse(card(fictionalRuns[1])).rows[0],'F-002');
const phantomDay={serviceDate:'2099-12-21',shift:{start:null,end:null},trips:[savedHeader,savedNamed]};
assert.deepEqual(M.clippedHeaderDuplicates(phantomDay,'2099-12-20'),[{id:'F-099',matchId:'F-002'}]);
assert.equal(M.clippedHeaderDuplicates(phantomDay,'2099-12-21').length,0);
assert.equal(M.clippedHeaderDuplicates({...phantomDay,trips:[{...savedHeader,notes:'Keep note'},savedNamed]},'2099-12-20').length,0);
assert.equal(M.clippedHeaderDuplicates({...phantomDay,trips:[savedHeader,{...savedNamed,status:1}]},'2099-12-20').length,0);
assert.equal(M.clippedHeaderDuplicates({...phantomDay,trips:[savedHeader,savedNamed,{...savedNamed,id:'F-003',riderName:'OTHER SAMPLE'}]},'2099-12-20').length,0);
assert.equal(M.clippedHeaderDuplicates({...phantomDay,trips:[savedHeader,{...savedNamed,dropArea:'Different street'}]},'2099-12-20').length,0);
console.log('Saved clipped-header duplicate review is exact, future-day only, guarded against ambiguity, progress or saved notes.');

// Status text is a separate field, never part of the rider name.
const labelSample={riderName:"ÁLEX O’NEILL-SMITH JR. Pending",who:'Álex',scheduled:495,scheduledDrop:570,pickupArea:rows[0].pickupArea,dropArea:rows[0].dropArea};
for(const tag of ['Pending','PENDING','Arrived at Pickup','En Route to Drop-Off','On Board','Completed','Canceled by Office','Today','Tomorro','· Pending','– Pending','Pending Ambulatory']){
  assert.equal(M.cleanRiderName("ÁLEX O’NEILL-SMITH JR. "+tag),"ÁLEX O’NEILL-SMITH JR.",tag);
}
for(const name of ["Mary Ann O’Neill-Smith","John Q. Public Jr.","Jane Doe III","Lee Return","Pending Smith","K.L.","DE LA CRUZ"])assert.equal(M.cleanRiderName(name),name);
assert.equal(M.cleanRiderName('Arrived at Pickup'),'');
assert.equal(M.cleanRiderName('Pending'),'');
const parsedLabel=M.parse(text.replace('TAYLOR EXAMPLE Tomorrow','TAYLOR EXAMPLE Pending'));
assert.equal(parsedLabel.rows[0].riderName,'TAYLOR EXAMPLE');
assert.equal(parsedLabel.rows[0].who,'Taylor');
assert.equal(parsedLabel.rows[2].kind,'Return');
assert.equal(M.newTrip(labelSample,'F-099').riderName,"ÁLEX O’NEILL-SMITH JR.");
assert.equal(M.deduplicate([{...rows[0],riderName:'TAYLOR EXAMPLE Pending'},rows[0]]).length,1);
assert.equal(M.match({...rows[0],riderName:'TAYLOR EXAMPLE Pending'},trips).id,'F-001');
assert.ok(M.validate({...rows[0],riderName:'Pending'}).includes('rider name'));
const oldTrip={...M.newTrip(labelSample,'F-099'),riderName:labelSample.riderName,status:2,actual:{'Arrived at Pickup':497},phone:'+15555550123',riderReference:'TEST-RIDER',notes:'Existing note',customerDetails:{riderName:'álex o’neill-smith jr. pending',name:labelSample.riderName,reference:'TEST-RIDER',phone:'+15555550123'}};
const expected=JSON.parse(JSON.stringify(oldTrip));
expected.riderName="ÁLEX O’NEILL-SMITH JR.";expected.customerDetails.riderName='álex o’neill-smith jr.';expected.customerDetails.name=expected.riderName;
assert.deepEqual(M.cleanSavedTripName(oldTrip),expected);
assert.deepEqual(M.cleanSavedTripName(oldTrip),expected,'Migration is idempotent');
const unrelated={...expected,riderName:labelSample.riderName,customerDetails:{riderName:'different rider',phone:'+15555550123'}};
M.cleanSavedTripName(unrelated);assert.equal(unrelated.customerDetails.riderName,'different rider');
console.log('Rider names drop OCR badges at intake and saved-state load; initials, punctuation, suffixes, contact links and actual ride progress are preserved.');
