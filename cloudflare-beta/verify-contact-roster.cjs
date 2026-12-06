const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { test } = require('node:test');
const manifest = require('./assets/manifest-core.js');

test('the local roster matches by reference and protects saved verification', async () => {
  const nodes = Object.fromEntries(
    ['contactRosterStatus','contactRosterFile','linkRider','copyPhoneFeedback',
      'contactReference','rememberRiderRoute','linkRiderError','saveContactReference','closeModal'].map(id=>[id,{}])
  );
  const data = new Map();
  let denyWrite=false;
  const context=vm.createContext({
    STORE:'test',contactRoster:null,$:id=>nodes[id],render(){},
    modal(){},closeModal(){},esc:String,toast(){},change(label,apply){apply();},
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
  assert.equal(resolve({riderReference:'DEMO-001',manifestPhone:'+16315550102'}).phone,'+16315550101');
  assert.match(resolve({riderReference:'DEMO-001',manifestPhone:'+16315550102'}).label,/Manifest number differs/);
  assert.equal(resolve({riderReference:'DEMO-001',manifestPhone:'631-555-0101'}).label.includes('differs'),false);
  assert.equal(resolve({riderReference:'DEMO-002'}).phone,'+16315550102');
  assert.equal(resolve({riderReference:'DEMO-003'}).verified,false);
  assert.equal(resolve({riderReference:'DEMO-004'}).phone,null);
  assert.equal(resolve({phone:'(631) 555-0104'}).verified,true);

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

  const repeat={id:'F-001',who:'Kai',riderName:'Kai Lane',pickupArea:'Public Library, Bay Shore, NY',
    dropArea:'Public Park, Islip, NY'};
  context.state={trips:[repeat]};
  context.selected=()=>repeat;
  assert.equal(context.contactRoster.repeatMatch(repeat),null);
  const remember=reference=>{
    nodes.linkRider.onclick();
    nodes.contactReference.value=reference;
    nodes.rememberRiderRoute.checked=true;
    nodes.saveContactReference.onclick();
  };
  remember('DEMO-001');
  assert.equal(repeat.riderReference,'DEMO-001');
  assert.equal(context.contactRoster.repeatMatch({...repeat,riderName:'  KAI   LANE '}).reference,'DEMO-001');
  assert.equal(context.contactRoster.repeatMatch({...repeat,pickupArea:repeat.dropArea,dropArea:repeat.pickupArea}).reference,'DEMO-001');
  assert.equal(context.contactRoster.repeatMatch({...repeat,riderName:'Kai L.'}),null);
  assert.equal(context.contactRoster.repeatMatch({...repeat,riderName:'Kai Laine'}),null);
  assert.equal(context.contactRoster.repeatMatch({...repeat,pickupArea:repeat.pickupArea+' Apt 2'}),null);
  await importCsv(csv('DEMO-001,Kai,L,631-555-0106,2026-12-07'));
  vm.runInContext(rosterScript,context);
  assert.equal(context.contactRoster.repeatMatch(repeat).reference,'DEMO-001','A roster edit and page reload retain a confirmed match');
  assert.equal(context.contactRoster.resolve(repeat).phone,'+16315550106');
  remember('DEMO-002');
  assert.equal(context.contactRoster.repeatMatch(repeat),null,'Conflicting confirmed contacts require manual matching');
  nodes.linkRider.onclick();
  nodes.contactReference.value='';
  nodes.saveContactReference.onclick();
  assert.equal(repeat.riderReference,undefined);
  assert.equal(context.contactRoster.repeatMatch(repeat).reference,'DEMO-001','Unlinking clears the association for that contact');
  await importCsv(csv('DEMO-001,Casey,T,631-555-0106,2026-12-07'));
  assert.equal(context.contactRoster.repeatMatch(repeat),null,'An identity change clears the saved association');

});

test('manifest contact metadata never becomes a verified number', () => {
  const row={riderName:'Kai Lane',who:'Kai',riderReference:'DEMO-001',scheduled:480,
    pickupArea:'Public Library, Bay Shore, NY',dropArea:'Public Park, Islip, NY',manifestPhone:'+16315550109'};
  const newTrip=manifest.newTrip(row,'F-001');
  assert.equal(newTrip.phone,'');
  assert.equal(newTrip.riderReference,'DEMO-001');
  assert.equal(newTrip.manifestPhone,'+16315550109');
  const other={...row,riderReference:'DEMO-002'};
  assert.equal(manifest.possibleDuplicate(row,other),false);
  assert.throws(()=>manifest.merge({trips:[newTrip]},[{row:other,target:newTrip.id}],480),/Rider references differ/);
  const old={...newTrip,phone:'+16315550101'};
  const result=manifest.merge({trips:[old]},[{row:{...row,manifestPhone:'+16315550108'},target:old.id}],480);
  assert.equal(result.day.trips[0].phone,old.phone);
  assert.equal(result.day.trips[0].manifestPhone,'+16315550108');
});
