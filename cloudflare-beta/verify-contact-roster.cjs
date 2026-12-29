const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { test } = require('node:test');
const manifest = require('./assets/manifest-core.js');

test('the local roster matches by reference and protects saved verification', async () => {
  const nodes = Object.fromEntries(
    ['contactRosterStatus','contactRosterFile','linkRider','copyPhoneFeedback','futureNotesText',
      'futureNotesStatus','confirmFutureNotes','closeModal','notes','rosterCheckpointStatus',
      'viewMasterRoster','exportContactRoster'].map(id=>[id,{}])
  );
  const data = new Map();
  let dialog=null, feedback='';
  let exported='';
  let denyWrite=false;
  const context=vm.createContext({
    STORE:'test',ManifestImport:manifest,contactRoster:null,$:id=>nodes[id],render(){},addressReportController:null,
    download(_name,body){exported=body;},
    crypto,change(_label,update){update();},
    modal(title,body){dialog={title,body};},closeModal(){dialog=null;},toast(message){feedback=message;},
    esc:value=>String(value).replace(/&/g,'&amp;').replace(/</g,'&lt;'),
    window:{addEventListener(){}},
    localStorage:{
      getItem:key=>data.get(key),
      setItem(key,value){if(denyWrite)throw Error('Storage unavailable');data.set(key,value);},
    },
    localServiceDate:()=> '2026-12-07',
  });
  const main=fs.readFileSync('assets/index.html','utf8');
  const numberParser=main.slice(main.indexOf('function messagePhone('),main.indexOf('let contactRoster'));
  const referenceParser=main.slice(main.indexOf('function validRiderReference('),main.indexOf('function tripContact('));
  vm.runInContext(numberParser+referenceParser,context);
  const rosterScript=fs.readFileSync('assets/contact-roster.js','utf8');
  vm.runInContext(rosterScript,context);
  const picker=nodes.contactRosterFile, status=nodes.contactRosterStatus;
  const header='Rider Reference,First Name,Last Initial,Phone Number,Verified On';
  const importCsv=text=>picker.onchange({target:{files:[{size:text.length,text:async()=>text}],value:'test.csv'}});
  const resolve=trip=>context.contactRoster.resolve(trip);
  await importCsv(fs.readFileSync('assets/contact-roster-example.csv','utf8'));
  assert.match(status.textContent,/4 total/);
  assert.equal(resolve({who:'Kai L.'}).phone,null,'The same name never supplies a number');
  assert.equal(resolve({who:'Riley'}).phone,null,'A first name alone never attaches a saved number');
  assert.match(context.contactRoster.hint({who:'Riley'}),/Confirm/);
  assert.equal(resolve({riderName:'  KAI   LANE '}).phone,'+16315550101');
  assert.match(resolve({riderName:'Kai Lane'}).notes,/main entrance/);
  assert.equal(resolve({riderName:'Kai Lane',skipRosterMatch:true}).phone,null);
  assert.equal(resolve({riderName:'Kai Lane',riderReference:'MISSING'}).phone,null);
  const manifestOnly=resolve({riderReference:'MISSING',manifestPhone:'631-555-0109'});
  assert.equal(manifestOnly.phone,'+16315550109');
  assert.equal(manifestOnly.verified,false);
  assert.match(manifestOnly.label,/Manifest number unverified/);
  assert.equal(resolve({riderReference:'DEMO-004',manifestPhone:'631-555-0109'}).phone,'+16315550109');
  assert.equal(resolve({riderReference:'DEMO-003',manifestPhone:'631-555-0109'}).phone,'+16315550103');
  assert.equal(resolve({riderReference:'DEMO-001',manifestPhone:'+16315550102'}).phone,'+16315550101');
  assert.match(resolve({riderReference:'DEMO-001',manifestPhone:'+16315550102'}).label,/Manifest number differs/);
  assert.equal(resolve({riderReference:'DEMO-001',manifestPhone:'631-555-0101'}).label.includes('differs'),false);
  assert.equal(resolve({riderReference:'DEMO-002'}).phone,'+16315550102');
  assert.equal(resolve({riderName:'Kai Lewis'}).phone,'+16315550102','A five-column refresh keeps the saved full name');
  assert.equal(resolve({riderReference:'DEMO-003'}).verified,false);
  assert.equal(resolve({riderReference:'DEMO-004'}).phone,null);
  assert.equal(resolve({phone:'(631) 555-0104'}).verified,true);
  assert.equal(resolve({riderName:'Lane, Kai',riderReference:'DEMO-001'}).phone,'+16315550101');
  assert.equal(resolve({who:'K.L.',riderReference:'DEMO-001'}).phone,'+16315550101');
  const crossed={riderName:'Kai Lane',riderReference:'DEMO-002',phone:'631-555-0102',manifestPhone:'631-555-0101'};
  assert.equal(resolve(crossed).phone,null);
  assert.equal(resolve(crossed).verified,false);
  assert.equal(resolve(crossed).name,'');
  assert.equal(resolve(crossed).notes,'');
  assert.match(resolve(crossed).label,/does not match this rider/);
  assert.equal(resolve({who:'Riley',riderReference:'DEMO-001'}).phone,null);
  assert.equal(resolve({...crossed,riderReference:'ARCHIVED',customerDetails:{
    reference:'ARCHIVED',riderName:'kai lane',name:'Kai Lewis',phone:'631-555-0102',verifiedOn:'2026-12-01',
  }}).phone,null);
  const cached=JSON.parse(data.get('test_contact_roster_v1'));
  cached.find(record=>record.reference==='DEMO-002').confirmedNames=['kai lane'];
  data.set('test_contact_roster_v1',JSON.stringify(cached));
  vm.runInContext(rosterScript,context);
  assert.equal(resolve({riderName:'Kai Lane'}).phone,'+16315550101','The roster name outranks a conflicting saved alias');
  assert.equal(resolve(crossed).phone,null,'A conflicting alias cannot override the other rider’s roster name');

  const csv=(...rows)=>[header,...rows].join('\r\n');
  await importCsv('\uFEFF'+csv('DEMO-001,"Kai",L,631-555-0105,','DEMO-002,Kai,L,631-555-0106,2026-12-01'));
  assert.match(status.textContent,/2 saved verified numbers kept/);
  assert.equal(resolve({riderReference:'DEMO-001'}).phone,'+16315550101');
  assert.equal(resolve({riderReference:'DEMO-002'}).phone,'+16315550102');

  const before=data.get('test_contact_roster_v1');
  for(const file of [
    csv('DEMO-001,Kai,L,999,'),
    csv('DEMO-001,Kai,L,631-555-0105,2026-02-31'),
    csv('DEMO-001,Kai,L,631-555-0105,2026-12-08'),
    csv('DEMO-001,Kai,L,631-555-0105,','DEMO-001,Kai,L,631-555-0106,'),
    csv('DEMO-001,"Kai,L,631-555-0105,'),
  ]){
    await importCsv(file);
    assert.match(status.textContent,/Roster unchanged/);
    assert.equal(data.get('test_contact_roster_v1'),before);
  }
  denyWrite=true;
  await importCsv(csv('DEMO-001,Kai,L,631-555-0105,2026-12-07'));
  assert.match(status.textContent,/Storage unavailable/);
  assert.equal(resolve({riderReference:'DEMO-001'}).phone,'+16315550101');
  denyWrite=false;

  const trip={riderReference:'DEMO-003'};
  assert.equal(context.contactRoster.saveVerified(trip,'+16315550105'),true);
  assert.equal(resolve(trip).verified,true);
  vm.runInContext(rosterScript,context);
  assert.equal(resolve({id:'another-run',riderReference:'DEMO-003'}).phone,'+16315550105');

  await importCsv(csv('LEGACY,Blair,E,631-555-0107,'));
  assert.match(context.contactRoster.hint({riderName:'Blair Example'}),/Confirm/);
  assert.equal(resolve({riderName:'Blair Example'}).phone,null);
  await importCsv('Full Name,Phone Number,Verified On,Notes,Name Aliases\nBlair Example,631-555-0107,,Use the side entrance.,Blaire Example');
  assert.equal(resolve({riderName:'Blair Example'}).phone,'+16315550107');
  assert.equal(resolve({riderName:'Blair Example'}).notes,'Use the side entrance.');
  assert.equal(resolve({riderName:'Blaire Example'}).phone,'+16315550107');
  await importCsv('Full Name,Phone Number,Verified On,Notes\nBlair Example,631-555-0107,,Ask at the desk.');
  assert.equal(resolve({riderName:'Blair Example'}).notes,'Ask at the desk.');
  const notedTrip={riderName:'Blair Example',notes:'Use the side ramp.'};
  context.contactRoster.editFutureNotes(notedTrip,notedTrip.notes);
  assert.equal(dialog.title,'Notes for future rides');
  assert.match(dialog.body,/Ask at the desk\.\s+Use the side ramp\./);
  assert.equal(resolve(notedTrip).notes,'Ask at the desk.','Opening the review leaves saved notes alone');
  nodes.futureNotesText.value='Ask at the desk.\n\nUse the side ramp.';
  nodes.confirmFutureNotes.onclick();
  assert.equal(dialog,null);
  assert.equal(notedTrip.notes,'Use the side ramp.');
  vm.runInContext(rosterScript,context);
  const future={riderName:'Blair Example'};
  context.contactRoster.fillRuns([future],'2026-12-09');
  assert.equal(future.customerDetails.notes,'Ask at the desk.\n\nUse the side ramp.');
  context.contactRoster.editFutureNotes(notedTrip,notedTrip.notes);
  assert.equal((dialog.body.match(/Use the side ramp\./g)??[]).length,1);
  const master=JSON.parse(data.get('test_contact_roster_v1'));
  master.find(entry=>entry.fullName==='Blair Example').notes='Changed in another tab.';
  data.set('test_contact_roster_v1',JSON.stringify(master));
  nodes.futureNotesText.value='Stale draft';
  nodes.confirmFutureNotes.onclick();
  assert.match(nodes.futureNotesStatus.textContent,/record changed/i);
  assert.equal(JSON.parse(data.get('test_contact_roster_v1')).find(entry=>entry.fullName==='Blair Example').notes,
    'Changed in another tab.');
  nodes.closeModal.onclick();
  context.contactRoster.editFutureNotes({who:'Blair'},'Never attach by first name');
  assert.equal(dialog,null);
  assert.match(feedback,/Link Saved Customer/);
  await importCsv('Full Name,Phone Number\nBlair Example,631-555-0107\nBlair Example,631-555-0108');
  assert.match(context.contactRoster.hint({riderName:'Blair Example'}),/Confirm/);
  assert.equal(resolve({riderName:'Blair Example'}).phone,null);

  const newRider={id:'F-011',riderName:'Marin Example',notes:'Use the west ramp.'};
  assert.equal(context.contactRoster.saveNote(newRider,newRider.notes),true);
  assert.match(newRider.riderReference,/^LOCAL-/);
  const later={id:'F-015',riderName:newRider.riderName};
  context.contactRoster.fillRuns([later],'2026-12-09');
  assert.equal(later.customerDetails.notes,newRider.notes);
  assert.equal(resolve(later).phone,null);
  assert.equal(context.contactRoster.saveNote(newRider,'Use the west ramp after 9.'),true);
  vm.runInContext(rosterScript,context);
  assert.equal(resolve(later).notes,'Use the west ramp after 9.');
  assert.equal(context.contactRoster.saveNote({who:'Blair'},'Do not guess'),false);
  assert.equal(context.contactRoster.saveNote({riderName:'Blair Example'},'Do not choose between duplicates'),false);
  assert.equal(context.contactRoster.recallIdentity({riderName:'Blair Example'}),'');
  assert.equal(context.contactRoster.recallIdentity(later),'reference:'+newRider.riderReference);

  const known={id:'F-021',riderName:'Kai Lane'};
  const ambiguous={id:'F-022',riderName:'Blair Example'};
  const checkpointManifest={id:'F-023',riderName:'Avery Sample',manifestPhone:'631-555-0111'};
  context.state={serviceDate:'2026-12-07',trips:[known,ambiguous,checkpointManifest]};
  const verified=resolve(known).phone;
  assert.ok(resolve(known).verified);
  context.contactRoster.phoneDraft(known,'631-555-0112');
  context.contactRoster.phoneDraft(ambiguous,'631-555-0113');
  context.contactRoster.checkpoint();
  assert.equal(resolve(known).phone,verified);
  assert.equal(resolve(known).enteredPhone,'+16315550112');
  assert.equal(resolve(ambiguous).enteredPhone,null);
  assert.equal(resolve(checkpointManifest).enteredPhone,null);
  assert.match(nodes.rosterCheckpointStatus.textContent,/1 entered numbers need a customer match/);
  nodes.viewMasterRoster.onclick();
  assert.match(dialog.body,/Kai Lane[\s\S]*6315550112/);
  nodes.exportContactRoster.onclick();
  assert.match(exported,/"Entered Phone"/);
  assert.match(exported,/6315550112/);
  assert.doesNotMatch(exported,/6315550113|6315550111/);
  // A verified save promotes the entered number and the next checkpoint does not restore it as pending.
  context.contactRoster.saveVerified(known,'+16315550112');
  context.contactRoster.checkpoint();
  assert.equal(resolve(known).phone,'+16315550112');
  assert.equal(resolve(known).enteredPhone,null);

  // Approved synthetic fixtures reproduce duplicated references, clipped OCR
  // badges and a crossed alias, without using anyone's operational records.
  const duplicateHeader=header+',Full Name,Name Aliases,Entered Phone';
  await importCsv([duplicateHeader,
    'TEST-DUP-A,Casey,H,631-555-0140,2026-12-06,CASEY HART,,',
    'TEST-DUP-B,Casey,P,631-555-0140,2026-12-07,CASEY HART,,',
    'TEST-OCR-A,Morgan,R,631-555-0141,2026-12-06,MORGAN REED,,',
    'TEST-OCR-B,Morgan,T,631-555-0142,2026-12-07,MORGAN REED Tomorro,,',
    'TEST-SUFFIX-A,Robin,F,631-555-0143,2026-12-06,Robin Finch Jr.,,',
    'TEST-SUFFIX-B,Robin,P,631-555-0143,2026-12-07,ROBIN FINCH JR,,',
    'TEST-ALIAS,Sam,R,631-555-0144,2026-12-07,SAM RIVER,ALEX HILL,',
    'TEST-UNVERIFIED-A,Avery,S,631-555-0145,2026-12-06,AVERY STONE,,',
    'TEST-UNVERIFIED-B,Avery,S,631-555-0145,,AVERY STONE,,',
    'TEST-PENDING-A,Reese,M,631-555-0146,2026-12-06,REESE MARSH,,',
    'TEST-PENDING-B,Reese,M,631-555-0146,2026-12-07,REESE MARSH,,631-555-0147',
  ].join('\n'));
  const duplicate={id:'F-040',riderName:'Casey Hart'};
  const beforeConsensus=data.get('test_contact_roster_v1');
  assert.equal(resolve(duplicate).phone,'+16315550140');
  assert.equal(resolve(duplicate).verified,true);
  assert.equal(resolve(duplicate).linked,false,'Phone agreement must not silently choose a customer identity');
  assert.match(resolve(duplicate).label,/agree on this verified number/);
  assert.match(context.contactRoster.hint(duplicate),/Duplicate records agree/);
  const coverage=context.contactRoster.importCoverage([duplicate,{...duplicate,id:'F-041'}]);
  assert.equal(coverage.verified,2);
  assert.equal(coverage.conflict,0);
  assert.equal(context.contactRoster.routeIdentity(duplicate),undefined);
  context.contactRoster.fillRuns([duplicate],'2026-12-08');
  assert.equal(duplicate.customerDetails,undefined,'Never copy notes/history from an ambiguous identity');
  assert.equal(context.contactRoster.saveNote(duplicate,'Unreviewed note'),false);
  assert.equal(data.get('test_contact_roster_v1'),beforeConsensus,'Matching a phone must not alter the roster');
  assert.equal(resolve({...duplicate,skipRosterMatch:true}).phone,null);
  assert.equal(resolve({...duplicate,riderReference:'WRONG-REFERENCE'}).phone,null);
  assert.equal(resolve({riderName:'Casey'}).phone,null);
  assert.equal(resolve({riderName:'Morgan Reed'}).phone,null,'Clipped OCR suffix exposes conflicting verified numbers');
  assert.equal(resolve({riderName:'Robin Finch Jr.'}).phone,'+16315550143');
  assert.equal(resolve({riderName:'Alex Hill'}).phone,null,'Unrelated imported aliases must not surface a verified phone');
  assert.match(context.contactRoster.hint({riderName:'Alex Hill'}),/Confirm/);
  assert.equal(resolve({riderName:'Alex Hill',riderReference:'TEST-ALIAS'}).phone,null);
  assert.equal(resolve({riderName:'Avery Stone'}).phone,null,'An unverified duplicate cannot authorize consensus');
  assert.equal(resolve({riderName:'Reese Marsh'}).phone,null,'A conflicting entered number requires review');
});

test('manifest contact metadata never becomes a verified number', () => {
  const row={riderName:'Kai Lane',who:'Kai',riderReference:'DEMO-001',scheduled:480,
    pickupArea:'Public Library, Bay Shore, NY',dropArea:'Public Park, Islip, NY',manifestPhone:'+16315550109'};
  const newTrip=manifest.newTrip(row,'F-001');
  assert.equal(newTrip.phone,'');
  assert.equal(newTrip.riderReference,'DEMO-001');
  assert.equal(newTrip.manifestPhone,'+16315550109');
  assert.equal(manifest.newTrip({...row,notes:'Wait by the station entrance.'},'F-002').notes,'Wait by the station entrance.');
  const other={...row,riderReference:'DEMO-002'};
  assert.equal(manifest.possibleDuplicate(row,other),false);
  assert.throws(()=>manifest.merge({trips:[newTrip]},[{row:other,target:newTrip.id}],480),/Rider references differ/);
  const old={...newTrip,phone:'+16315550101'};
  const result=manifest.merge({trips:[old]},[{row:{...row,manifestPhone:'+16315550108'},target:old.id}],480);
  assert.equal(result.day.trips[0].phone,old.phone);
  assert.equal(result.day.trips[0].manifestPhone,'+16315550108');
});

