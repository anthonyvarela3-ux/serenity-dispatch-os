const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
(async()=>{
 const html=fs.readFileSync('assets/index.html','utf8'),ids={},saved={};
 const decode=s=>s.replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&');
 class Element{
   constructor(id){this.id=id;this.value='';this.dataset={};this.style={};this.attributes={};this.classList={toggle(){},contains(){return false;}};}
   addEventListener(type,fn){this[type]??=fn;}setAttribute(n,v){this.attributes[n]=v;}removeAttribute(n){delete this.attributes[n];}
   querySelector(){return new Element();}querySelectorAll(){return [];}focus(){}remove(){}
   set innerHTML(v){this.html=v;for(const m of v.matchAll(/<[^>]*\bid="([^"]+)"[^>]*>/g)){ids[m[1]]=new Element(m[1]);const value=m[0].match(/\bvalue="([^"]*)"/);if(value)ids[m[1]].value=decode(value[1]);}}
   get innerHTML(){return this.html;}
 }
 for(const m of html.split('<script>')[0].matchAll(/id="([^"]+)"/g))ids[m[1]]=new Element(m[1]);
 ids.modalRoot.hidden=true;
 let readText='',terminateCount=0,refreshes=0;
 const timers=new Map();
 const context=vm.createContext({console,confirm:()=>true,setTimeout(task,delay){const id=Symbol();timers.set(id,{task,delay});return id;},clearTimeout(id){timers.delete(id);},setInterval(){},
   document:{visibilityState:'visible',documentElement:new Element(),getElementById:id=>ids[id]??null,querySelectorAll:()=>[],addEventListener(){},createElement:()=>new Element(),body:{appendChild(){}}},
   window:{addEventListener(){},Tesseract:{createWorker:async()=>({setParameters:async()=>{},recognize:async()=>({data:{text:readText}}),terminate:async()=>{terminateCount++;}})}},
   localStorage:{getItem:k=>saved[k]??null,setItem:(k,v)=>saved[k]=v},
 });
 const run=s=>vm.runInContext(s,context);
 run(html.split('<script>')[1].split('</script>')[0]);run(fs.readFileSync('assets/manifest-core.js','utf8'));
 const firstText='ALEX EXAMPLE\nPU: 08:00 AM\nPublic Library, Alpha, NY 11701\nDO: 08:30 AM\nPublic Station, Beta, NY 11702';
 readText=firstText+'\nJAMIE SAMPLE\nPU: 10:00 AM\nPublic Station, Beta, NY 11702\nDO: 10:30 AM\nPublic Library, Gamma, NY 11703';
 context.initialText=readText;
 run("state=seed();state.serviceDate=localServiceDate();state.clockMode='simulation';state.clock=600;state.forecastClock=600;state.trips=ManifestImport.parse(initialText).rows.map((r,i)=>ManifestImport.newTrip(r,'F-00'+(i+1)));state.tripSeq=2;state.selected='F-001';state.trips[0].status=3;state.trips[0].actual={'On Board':590};state.trips[0].notes='Keep entrance';state.trips[0].phone='+15555550123';state.shift.start=420;render();");
 context.markRefresh=auto=>{assert.equal(auto,true,'Accepted manifest triggers automatic ETA preview');refreshes++;};run('routingProvider={manifestChanged:markRefresh,ride:()=>null,connection:()=>null,tick(){}};');
 const original=run('JSON.stringify(state)');
 run(fs.readFileSync('assets/manifest-import.js','utf8'));
 // A separate add-only flow preserves the active trip, shift and existing assignments.
 ids.addOneRun.onclick();
 assert.match(ids.modalRoot.innerHTML,/Add One Run/);
 ids.manualOneRun.onclick();
 assert.match(ids.modalRoot.innerHTML,/Review Added Run/);
 assert.doesNotMatch(ids.modalRoot.innerHTML,/Replace Unstarted Manifest/);
 ids.mrName0.value='Casey Test Pending';ids.mrPickup0.value='11:30';ids.mrDrop0.value='12:00';
 ids.mrFrom0.value='Public Library, Gamma, NY 11703';ids.mrTo0.value='Public Station, Delta, NY 11704';
 assert.equal(run('JSON.stringify(state)'),original);
 ids.applyManifest.onclick();
 assert.equal(run('state.trips.length'),3);
 assert.equal(run('state.trips[2].scheduled'),690);
 assert.equal(run('state.trips[2].riderName'),'Casey Test');
 assert.equal(run('state.trips[2].status'),0);
 assert.equal(run('JSON.stringify(state.trips[0])'),JSON.stringify(JSON.parse(original).trips[0]));
 assert.equal(run('JSON.stringify(state.shift)'),JSON.stringify(JSON.parse(original).shift));
 assert.equal(refreshes,1);
 const added=run('JSON.stringify(state)');
 ids.addOneRun.onclick();ids.manualOneRun.onclick();
 ids.mrName0.value='Casey Test';ids.mrPickup0.value='11:30';ids.mrDrop0.value='12:00';
 ids.mrFrom0.value='Public Library, Gamma, NY 11703';ids.mrTo0.value='Public Station, Delta, NY 11704';
 ids.applyManifest.onclick();
 assert.match(ids.manifestApplyError.textContent,/already on the manifest/);
 assert.equal(run('JSON.stringify(state)'),added);
 run('closeModal();undo()');
 assert.equal(run('JSON.stringify(state)'),original);
 refreshes=0;
 ids.addOneRun.onclick();
 const twoRuns=JSON.parse(original);
 await ids.manifestFiles.onchange({target:{files:[{name:'multiple.json',size:500,text:async()=>JSON.stringify({format:'serenity-001',data:twoRuns})}],value:'multiple.json'}});
 assert.match(ids.modalRoot.innerHTML,/exactly one|Choose one run/);
 assert.equal(run('JSON.stringify(state)'),original);
 ids.retryManifest.onclick();
 readText='CASEY TEST Pending\nPU: 11:30 AM\nPublic Library, Gamma, NY 11703\nDO: 12:00 PM\nPublic Station, Delta, NY 11704';
 await ids.manifestFiles.onchange({target:{files:[{name:'one.png',type:'image/png',size:1000}],value:'one.png'}});
 assert.match(ids.modalRoot.innerHTML,/Review Added Run/);
 assert.equal(ids.mrName0.value,'CASEY TEST');
 assert.equal(ids.mrTarget0.value,'new');ids.applyManifest.onclick();
 assert.equal(run('state.trips.length'),3);assert.equal(refreshes,1);
 run('undo()');assert.equal(run('JSON.stringify(state)'),original);
 refreshes=0;terminateCount=0;
 ids.addOneRun.onclick();ids.manualOneRun.onclick();
 ids.mrName0.value='New Example';ids.mrPickup0.value='10:00';ids.mrDrop0.value='10:20';
 ids.mrFrom0.value='Public Library, Gamma, NY 11703';ids.mrTo0.value='Public Station, Delta, NY 11704';
 let overlapPrompt='';
 context.confirm=message=>{overlapPrompt=message;return false;};
 ids.applyManifest.onclick();
 assert.match(overlapPrompt,/overlaps scheduled ride/);
 assert.equal(run('JSON.stringify(state)'),original);
 context.confirm=()=>true;run('closeModal()');
 console.log('Add One Run passes manual input, OCR, duplicate rejection, multi-run file rejection, active state preservation, one route refresh, and Undo.');
  ids.changeManifest.onclick();
 assert.match(ids.modalRoot.innerHTML,/Change Existing Manifest/);
 assert.match(ids.modalRoot.innerHTML,/<input class="manifest-file-picker"[^>]*>/);
 assert.doesNotMatch(ids.modalRoot.innerHTML,/<input[^>]*\bhidden\b[^>]*>/);
 readText='JAMIE SAMPLE\nPU: 10:15 AM\nPublic Station, Beta, NY 11702\nDO: 10:45 AM\nPublic Library, Gamma, NY 11703\nCASEY TEST\nPU: 11:30 AM\nPublic Library, Gamma, NY 11703\nDO: 12:00 PM\nPublic Station, Delta, NY 11704';
 const file={name:'test.png',type:'image/png',size:1000};
 await ids.manifestFiles.onchange({target:{files:[{...file,type:''}],value:'test.png'}});
 assert.equal(terminateCount,1);assert.match(ids.modalRoot.innerHTML,/Review Manifest Changes/);
 assert.equal(ids.mrTarget0.value,'F-002');assert.equal(ids.mrTarget1.value,'new');
 assert.equal(run('JSON.stringify(state)'),original,'OCR and review never change the current day');
 ids.applyManifest.onclick();
 assert.equal(run('state.trips.length'),3);assert.equal(run("state.trips.find(t=>t.id==='F-002').scheduled"),615);
 assert.equal(run("state.trips[0].actual['On Board']"),590);assert.equal(run('state.trips[0].notes'),'Keep entrance');
 assert.equal(run('state.trips[0].phone'),'+15555550123');assert.equal(run('state.shift.start'),420);assert.equal(refreshes,1);
 assert.ok(saved[run("STORE+'_before_manifest'")]);assert.ok(ids.modalRoot.hidden);
 run('undo()');assert.equal(run('JSON.stringify(state)'),original,'Undo restores exact operational state');
 ids.uploadNewManifest.onclick();readText=firstText;
 await ids.manifestFiles.onchange({target:{files:[file],value:'test.png'}});
 ids.manifestServiceDate.value=run("new Date(Date.parse(localServiceDate()+'T00:00:00Z')+86400000).toISOString().slice(0,10)");
 ids.applyManifest.onclick();
 assert.equal(run('state.trips.length'),1);assert.equal(run('state.trips[0].status'),0);assert.equal(run('state.shift.start'),null);
 run('undo()');assert.equal(run('JSON.stringify(state)'),original,'New-day replacement also has a complete Undo');
 ids.changeManifest.onclick();
 await ids.manifestFiles.onchange({target:{files:[{name:'bad.pdf',type:'application/pdf',size:1000}],value:'bad.pdf'}});
 assert.match(ids.modalRoot.innerHTML,/Manifest not changed/);assert.equal(run('JSON.stringify(state)'),original);
 const ocr=context.window.Tesseract;
 const createWorker=ocr.createWorker;
 let started,finishStart;
 const didStart=new Promise(resolve=>{started=resolve;});
 ocr.createWorker=()=>new Promise(resolve=>{finishStart=resolve;started();});
 ids.retryManifest.onclick();
 const upload=ids.manifestFiles.onchange({target:{files:[file],value:file.name}});
 await didStart;
 assert.match(ids.modalRoot.innerHTML,/Reading manifest screenshots/);
 const startTimeout=[...timers.values()].find(timer=>timer.delay===60000);
 assert.ok(startTimeout);startTimeout.task();
 await upload;
 assert.match(ids.modalRoot.innerHTML,/took too long to start/);
 assert.equal(run('JSON.stringify(state)'),original);
 finishStart(await createWorker());
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(terminateCount,3,'A worker that starts after timeout is released');
 ocr.createWorker=createWorker;
 ids.retryManifest.onclick();
 let finishRead;
 const savedFile={name:'backup.json',size:1000,text:()=>new Promise(resolve=>{finishRead=resolve;})};
 const jsonUpload=ids.manifestFiles.onchange({target:{files:[savedFile],value:savedFile.name}});
 await new Promise(resolve=>setImmediate(resolve));
 assert.match(ids.modalRoot.innerHTML,/Reading manifest file/);
 ids.cancelManifestOCR.onclick();
 await jsonUpload;
 ids.uploadNewManifest.onclick();
 finishRead(JSON.stringify({format:'serenity-001',data:{trips:[]}}));
 await new Promise(resolve=>setImmediate(resolve));
 assert.match(ids.modalRoot.innerHTML,/Upload New Manifest/);
 assert.equal(run('JSON.stringify(state)'),original);
 console.log('Manifest UI passes screenshot review, merge, Undo, file validation, OCR timeout and cleanup, and canceled file reads.');

 ids.uploadNewManifest.onclick();
 readText=[
   'ASSIGNED TOMORROW','Q Search',
   'PU: 07:50 AM','1 Sample Plaza, Alpha, NY 11701','DO: 08:50 AM','2 Sample Road, Beta, NY 11702',
   'MORGAN EXAMPLE','PU: 02:00 PM','3 Sample Avenue, Gamma, NY 11703','B0: 02:11 PM','4 Sample Lane, Delta, NY 11704',
   'JAMIE EXAMPLE','PU: 03:00 PM','2 Sample Road, Beta, NY 11702','DO: 03:11 PM','1 Sample Plaza, Alpha, NY 11701',
 ].join('\n');
 await ids.manifestFiles.onchange({target:{files:[file],value:file.name}});
 assert.equal(ids.mrName0.value,'');
 assert.equal(ids.mrFrom1.value,'3 Sample Avenue, Gamma, NY 11703');
 assert.equal(ids.mrTo1.value,'4 Sample Lane, Delta, NY 11704');
 assert.equal(ids.mrDrop1.value,'14:11');
 ids.acceptManifestTop.onclick();
 assert.match(ids.manifestApplyError.textContent,/Run 1.*rider name/);
 ids.mrConfirm0.onclick();
 assert.equal(ids.mrName0.value,'JAMIE EXAMPLE');
 assert.equal(ids.mrKind2.value,'Return');
 ids.acceptManifestTop.onclick();
 assert.equal(ids.modalRoot.hidden,true);
 assert.equal(run('state.trips.length'),3);
 assert.equal(run('state.trips[2].kind'),'Return');
 console.log('Manifest UI recovers both stops and saves the paired trip after confirming the rider.');

 context.fictionalCompletedDay={serviceDate:'2026-11-20',clockMode:'device',trips:[{
   id:'F-001',riderName:'KAI LANE',who:'Kai',scheduled:900,scheduledDrop:911,
   pickupArea:'Bay Shore Public Library, Bay Shore, NY',dropArea:'Belmont Lake State Park, North Babylon, NY',
   status:6,outcome:'Completed',actual:{Finished:926},kind:'Return'
 }]};
 saved[run("STORE+'_before_manifest'")]=JSON.stringify({format:'serenity-001',data:context.fictionalCompletedDay});
 run("localServiceDate=()=> '2026-12-06';state=seed();state.serviceDate='2026-12-06'");
 readText='ASSIGNED TOMORROW\nKAI LANE\nPU: 03:00 PM\nBay Shore Public Library, Bay Shore, NY\nDO: 03:11 PM';
 ids.uploadNewManifest.onclick();
 await ids.manifestFiles.onchange({target:{files:[file],value:file.name}});
 assert.equal(ids.mrTo0.value,'Belmont Lake State Park, North Babylon, NY');
 assert.equal(ids.mrKind0.value,'Return');
 assert.match(ids.modalRoot.innerHTML,/Filled from the completed run on Friday, November 20, 2026/);
 assert.doesNotMatch(ids.modalRoot.innerHTML,/Drop-off address needed/);
 const historyKey=run("STORE+'_completed_route_history'");
 assert.equal(saved[historyKey],undefined,'The review itself does not archive');
 ids.mrFrom0.value+=' Apt 2';
 ids.applyManifest.onclick();
 assert.match(ids.manifestApplyError.textContent,/Run 1 changed/);
 assert.equal(ids.mrTo0.value,'');
 assert.equal(run('state.serviceDate'),'2026-12-06');
 ids.uploadNewManifest.onclick();
 await ids.manifestFiles.onchange({target:{files:[file],value:file.name}});
 ids.applyManifest.onclick();
 assert.equal(run('state.serviceDate'),'2026-12-07');
 assert.equal(run("state.trips[0].dropArea"),'Belmont Lake State Park, North Babylon, NY');
 assert.match(saved[historyKey],/Bay Shore Public Library/,'A previous backup survives starting a later day');
 run("localServiceDate=()=> '2026-12-07';state=seed();state.serviceDate='2026-12-07'");
 ids.uploadNewManifest.onclick();
 await ids.manifestFiles.onchange({target:{files:[file],value:file.name}});
 assert.equal(ids.mrTo0.value,'Belmont Lake State Park, North Babylon, NY');
 console.log('Screenshot review fills a missing destination from completed history, rechecks edited evidence, and retains the earlier day after import.');


 const payrollKey=run("STORE+'_payroll_hours_v1'");
 let exported;
 context.crypto=globalThis.crypto;
 context.recordExport=(name,content)=>{exported={name,content:JSON.parse(content)};};
 run('download=recordExport;state=seed();state.serviceDate=localServiceDate();state.clockMode="device";deviceTime=()=>"08:00";');
 run(fs.readFileSync('assets/payroll-hours.js','utf8'));
 ids.shift.onclick();
 run('deviceTime=()=>"14:30"');
 ids.shift.onclick();
 run('change("Correct shift time",()=>state.shift.end=880);undo();');
 const entries=JSON.parse(saved[payrollKey]);
 assert.deepEqual(entries.map(event=>event.action),['clock-in','clock-out','correction','undo']);
 assert.equal(entries.at(-1).end,870);
 assert.ok(entries.every((event,index)=>index===0||event.at>entries[index-1].at));
 run('state.clockMode="simulation";change("Correct shift time",()=>state.shift.end=875);');
 assert.deepEqual(JSON.parse(saved[payrollKey]),entries);
 run('state.clockMode="device";state.shift.end=870;');
 ids.uploadNewManifest.onclick();readText=firstText;
 await ids.manifestFiles.onchange({target:{files:[file],value:file.name}});
 ids.manifestServiceDate.value='2026-12-08';
 ids.applyManifest.onclick();
 assert.equal(run('state.shift.start'),null);
 assert.deepEqual(JSON.parse(saved[payrollKey]),entries,'Starting a new manifest preserves the payroll audit');
 ids.exportPayrollHours.onclick();
 assert.match(exported.name,/^ADS_Payroll_Hours_/);
 assert.deepEqual(exported.content,{format:'serenity-payroll-1',events:entries});
 assert.ok(entries.every(event=>Object.keys(event).sort().join(',')==='action,at,date,end,id,start'));
 console.log('Payroll audit preserves clock events and Undo across manifest imports and exports shift fields only.');

 run(fs.readFileSync('assets/contact-roster.js','utf8'));
 context.fictionalRoster='Rider Reference,Full Name,Phone Number,Verified On\n'+
   'TEST-001,Alex Example,631-555-0101,\nTEST-002,Jamie Sample,+442079460957,2026-12-07';
 run(`
   state=seed();state.serviceDate=localServiceDate();
   state.trips=ManifestImport.parse(initialText).rows.map((row,index)=>
     ManifestImport.newTrip({...row,riderReference:'TEST-00'+(index+1)},'F-00'+(index+1)));
   state.trips[0].manifestPhone='+16315550109';
   state.selected=state.trips[0].id;
   contactRoster.loadSheet(fictionalRoster);
   render();
 `);
 assert.equal(ids.phone.value,'+16315550101','The unverified number stays available to verify');
 assert.equal(ids.dispatchVerifiedPhone.innerHTML,'');
 assert.doesNotMatch(ids.customerMain.innerHTML,/verified-phone-number/);
 ids.savePhone.onclick();
 for(const element of [ids.dispatchVerifiedPhone,ids.customerMain]){
   assert.match(element.innerHTML,/class="verified-phone-number">631-555-0101</);
   assert.doesNotMatch(element.innerHTML,/555.?0109/);
 }
 assert.match(ids.dispatchVerifiedPhone.innerHTML,/Run 1 · Verified phone/);
 assert.match(ids.contactStatus.textContent,/Manifest number differs/);
 run("logStep(state.trips[0]);state.selected=state.trips[1].id;render();");
 assert.match(ids.dispatchVerifiedPhone.innerHTML,/Run 1 · Verified phone/);
 assert.match(ids.customerMain.innerHTML,/class="verified-phone-number">\+442079460957</);
 run("state.trips[0].status=5;logStep(state.trips[0]);");
 assert.match(ids.dispatchVerifiedPhone.innerHTML,/Run 2 · Verified phone/);
 assert.match(ids.customerMain.innerHTML,/class="verified-phone-number">\+442079460957</);
 assert.doesNotMatch(ids.dispatchVerifiedPhone.innerHTML,/631-555-0101/);
 console.log('Verified numbers appear on Dispatch and Customer, follow the active run and handoff, and exclude unverified and conflicting numbers.');
 run(`
   state.handoff=null;state.trips[0].status=1;state.trips[0].outcome=null;
   state.trips[0].riderReference='TEST-002';state.trips[0].phone='+442079460957';
   state.selected=state.trips[0].id;render();
 `);
 assert.match(ids.customerMain.innerHTML,/F-001[\s\S]*ALEX EXAMPLE/i);
 assert.match(ids.customerMain.innerHTML,/Phone hidden because the saved contact does not match/);
 assert.doesNotMatch(ids.customerMain.innerHTML,/Jamie|442079460957/);
 assert.doesNotMatch(ids.dispatchVerifiedPhone.innerHTML,/442079460957/);
 assert.equal(ids.phone.value,'');
 assert.equal(ids.copyRecipient.disabled,true);
 assert.equal(ids.messageRecipient.textContent,'');
 ids.linkRider.onclick();
 assert.equal(ids.contactReference.value,'TEST-001');
 ids.contactReference.value='TEST-002';
 ids.saveContactReference.onclick();
 assert.match(ids.linkRiderError.textContent,/Choose the matching rider/);
 ids.contactReference.value='TEST-001';
 ids.saveContactReference.onclick();
 assert.equal(run('state.trips[0].phone'),'');
 assert.match(ids.customerMain.innerHTML,/F-001[\s\S]*ALEX EXAMPLE/i);
 assert.match(ids.customerMain.innerHTML,/631-555-0101/);
 assert.equal(ids.copyRecipient.disabled,false);
 console.log('A crossed contact cannot replace the rider heading or expose a phone number, and relinking clears the old per-run number.');

 const addedRide='CASEY TEST\nPU: 11:30 AM\nPublic Library, Gamma, NY 11703\nDO: 12:00 PM\nPublic Station, Delta, NY 11704';
 const sameDayFirst=firstText.replace('ALEX EXAMPLE','JORDAN IMAGINED');
 context.sameDayOriginal=context.initialText.replace(firstText,sameDayFirst);
 run(`
   state=seed();state.serviceDate=localServiceDate();
   state.trips=ManifestImport.parse(sameDayOriginal).rows.map((row,index)=>
     ManifestImport.newTrip(row,'F-00'+(index+1)));
   state.tripSeq=2;state.selected='F-001';
   state.trips[0].phone='+16315550111';
   state.trips[0].notes='Verified entrance';
   state.trips[1].riderReference='TEST-002';
   render();
 `);
 readText='ASSIGNED TODAY\n'+context.sameDayOriginal+'\n'+addedRide;
 ids.uploadNewManifest.onclick();
 await ids.manifestFiles.onchange({target:{files:[file],value:file.name}});
 assert.match(ids.modalRoot.innerHTML,/Review Manifest Changes/);
 assert.equal(ids.mrTarget0.value,'F-001');
 assert.equal(ids.mrTarget1.value,'F-002');
 assert.equal(ids.mrTarget2.value,'new');
 ids.applyManifest.onclick();
 assert.ok(ids.modalRoot.hidden,'A same-day upload does not reopen the phone-number prompt');
 assert.equal(run('state.trips.length'),3);
 assert.equal(run('contactRoster.resolve(state.trips[0]).phone'),'+16315550111','The number verified just for this run survives');
 assert.equal(run('state.trips[0].notes'),'Verified entrance');
 assert.equal(run('contactRoster.resolve(state.trips[1]).phone'),'+442079460957');
 assert.equal(run('contactRoster.resolve(state.trips[2]).phone'),null,'The new rider cannot inherit a different rider’s number');
 assert.equal(ids.dayPhoneCheck.textContent,'Check phone numbers · 1 rider');
 ids.dayPhoneCheck.onclick();
 assert.match(ids.modalRoot.innerHTML,/CASEY TEST/);
 assert.doesNotMatch(ids.modalRoot.innerHTML,/JORDAN IMAGINED|JAMIE SAMPLE/);
 run('closeModal();state.shift.start=420;state.trips[0].status=1;state.trips[0].actual={"En Route to Pickup":470};render();');

 readText=sameDayFirst+'\n'+addedRide;
 ids.uploadNewManifest.onclick();
 await ids.manifestFiles.onchange({target:{files:[file],value:file.name}});
 assert.match(ids.modalRoot.innerHTML,/Review New Manifest/);
 ids.mrPickup1.value='11:40';
 ids.applyManifest.onclick();
 assert.match(ids.modalRoot.innerHTML,/Review Manifest Changes/);
 assert.equal(ids.mrPickup1.value,'11:40','Edits survive switching to the same-day review');
 assert.equal(run('state.trips[2].scheduled'),690,'The first confirmation leaves the saved manifest untouched');
 ids.applyManifest.onclick();
 assert.ok(ids.modalRoot.hidden);
 assert.equal(run('state.trips[2].scheduled'),700);
 assert.equal(run('state.trips[0].actual["En Route to Pickup"]'),470);
 assert.equal(run('state.shift.start'),420);
 assert.equal(run('contactRoster.resolve(state.trips[0]).phone'),'+16315550111');
 console.log('Same-day manifest uploads preserve per-run and roster phones, notes and shift progress. The manual check lists the new rider.');

 context.caseyRoster='Rider Reference,Full Name,Phone Number,Verified On,Notes\nTEST-003,Casey Test,,,"=Fictional note"';
 run(`
   contactRoster.loadSheet(caseyRoster);
   state.selected=state.trips[2].id;render();
 `);
 assert.match(ids.contactRosterStatus.textContent,/1 without a number/);
 ids.phone.value='631-555-0119';
 ids.savePhone.onclick();
 assert.ok(ids.modalRoot.hidden,'An identified rider saves to the roster and applies to the run in one step');
 assert.equal(run('contactRoster.resolve(state.trips[2]).phone'),'+16315550119');
 assert.equal(run('contactRoster.resolve({riderName:"CASEY TEST Pending"}).phone'),'+16315550119');
 assert.equal(run('contactRoster.resolve({riderName:"Casey"}).phone'),null);
 ids.phoneTypeHome.value='631-555-0114';ids.phoneTypeHome.oninput();
 ids.phoneTypeCell.value='631-555-0115';ids.phoneTypeCell.oninput();
 ids.phoneTypeFacility.value='631-555-0116';ids.phoneTypeFacility.oninput();
 ids.savePhoneTypes.onclick();
 assert.match(ids.phoneTypeFeedback.textContent,/saved/);
 assert.equal(ids.phoneTypeHome.value,'+16315550114');
 assert.equal(ids.phoneTypeFacility.value,'+16315550116');
 assert.equal(run('contactRoster.resolve(selected()).phone'),'+16315550119');
 ids.phoneTypeCell.value='631-555-0117';ids.phoneTypeCell.oninput();
 ids.updateEtas.click();
 run('render()');
 assert.equal(ids.phoneTypeCell.value,'+16315550117');
 let rosterExport;
 context.captureRoster=(name,csv)=>{rosterExport={name,csv};};
 run('download=captureRoster');
 ids.exportContactRoster.onclick();
 assert.match(rosterExport.name,/Elite_Dispatch_Contact_Roster_.*\.csv/);
 assert.match(rosterExport.csv,/"Home Phone","Cell Phone","Facility Phone"/);
 assert.match(rosterExport.csv,/"'\+16315550114","'\+16315550117","'\+16315550116"/);
 assert.match(rosterExport.csv,/"\'\+16315550119"/);
 assert.match(rosterExport.csv,/"\'=Fictional note"/,'Text that starts like a spreadsheet formula is exported as text');
 context.exportedRoster=rosterExport.csv;
 run('contactRoster.loadSheet(exportedRoster);render()');
 assert.equal(run('contactRoster.resolve({riderName:"Casey Test"}).notes'),'=Fictional note');
 assert.equal(run('contactRoster.resolve({riderName:"Casey Test"}).phone'),'+16315550119');
 console.log('Verified numbers fill the day and later matching manifests, and the local roster can export and restore verification, aliases and notes.');

 const transferLocation=fs.readFileSync('assets/address-reports.js','utf8');
 run(transferLocation);
 run("state.clockMode='device';state.selected=state.trips[2].id;render()");
 ids.reportAddress.onclick();
 ids.addressProposed.value='Public Library side entrance';
 ids.addressNotes.value='Use the painted ramp.';
 ids.addressBasis.value='Facility confirmed';
 ids.saveAddressReport.onclick();
 assert.equal(run('addressReportController.snapshot().length'),1);
 ids.endOfDayReport.onclick();
 assert.match(ids.modalRoot.innerHTML,/Download Master Roster/);
 ids.downloadNightRoster.onclick();
 assert.match(rosterExport.csv,/"Location Reports"/);
 assert.match(rosterExport.csv,/Use the painted ramp/);
 // The morning import works without today's roster or the previous browser's location-log storage.
 delete saved[run("STORE+'_contact_roster_v1'")];
 delete saved[run("STORE+'_address_reports'")];
 run(transferLocation);
 run(fs.readFileSync('assets/contact-roster.js','utf8'));
 run("state.serviceDate='2099-12-09';state.trips[2].id='F-066';state.selected='F-066';render()");
 ids.dayPhoneCheck.onclick();
 await ids.dayPhoneRoster.onchange({target:Object.assign(ids.dayPhoneRoster,{files:[{
   size:rosterExport.csv.length,text:async()=>rosterExport.csv,
 }]})});
 assert.equal(run("contactRoster.resolve(selected()).phone"),'+16315550119');
 assert.equal(run("contactRoster.resolve(selected()).notes"),'=Fictional note');
 assert.equal(ids.phoneTypeHome.value,'+16315550114');
 assert.equal(ids.phoneTypeCell.value,'+16315550117');
 assert.equal(ids.phoneTypeFacility.value,'+16315550116');
 assert.equal(run('addressReportController.snapshot().length'),0);
 assert.match(ids.savedAddressCorrections.innerHTML,/Use the painted ramp/);
 assert.doesNotMatch(run('selected().pickupArea'),/side entrance/i);
 assert.match(ids.modalRoot.innerHTML,/Contact sheet loaded/);
 ids.downloadMorningRoster.onclick();
 assert.match(rosterExport.csv,/Use the painted ramp/);
 console.log('End-of-day roster CSV imports through the next morning phone check and recalls verified numbers, notes and matched location reports.');
 // Re-upload a complete future day after a previous bad upload, then repair
 // using the explicit replacement button. Saved contact data is available in review.
 run(`closeModal();state=seed();state.serviceDate='2099-12-21';state.shift={start:null,end:null};
 state.trips=ManifestImport.parse(initialText.replace('ALEX EXAMPLE','AVA ORIGINAL').replace('JAMIE SAMPLE','BEN ORIGINAL')).rows.map((row,i)=>ManifestImport.newTrip(row,'F-00'+(i+1)));
 state.trips.push({...state.trips[0],id:'F-003',riderName:'No Vehicle Assigned',who:'No'});
 state.tripSeq=3;state.selected='F-001';
 contactRoster.loadSheet('Full Name,Phone Number,Verified On\\nAva Original,631-555-0101,2026-12-07\\nBen Original,631-555-0102,2026-12-07');
 render();`);
 ids.changeManifest.onclick();readText=context.initialText.replace('ALEX EXAMPLE','AVA ORIGINAL').replace('JAMIE SAMPLE','BEN ORIGINAL');
 await ids.manifestFiles.onchange({target:{files:[file],value:file.name}});
 assert.match(ids.modalRoot.innerHTML,/Replace Unstarted Manifest/);
 assert.match(ids.manifestContactCoverage.textContent,/2 verified/);
 ids.replaceUnstartedManifest.onclick();
 assert.equal(run('state.trips.length'),2);
 assert.equal(run('contactRoster.resolve(state.trips[0]).verified'),true);
 assert.equal(run('contactRoster.resolve(state.trips[1]).verified'),true);
 run('closeModal();undo()');assert.equal(run('state.trips.length'),3);
 run(`contactRoster.loadSheet('Full Name,Phone Number,Verified On,Cell Phone,Home Phone,Entered Phone\\nCora Original,,,631-555-0133,,\\nDara Original,,,,,631-555-0134\\nEvan Original,,,631-555-0135,631-555-0136,');`);
 const savedCell=JSON.parse(run('JSON.stringify(contactRoster.resolve({riderName:"Cora Original"}))'));
 const savedEntered=JSON.parse(run('JSON.stringify(contactRoster.resolve({riderName:"Dara Original"}))'));
 assert.equal(savedCell.phone,'+16315550133');assert.equal(savedCell.verified,false);
 assert.equal(savedEntered.phone,'+16315550134');assert.equal(savedEntered.verified,false);
 assert.equal(run('contactRoster.resolve({riderName:"Evan Original"}).phone'),null);
 console.log('Pre-save contact coverage, explicit future-day repair, saved verified numbers, unverified single-number fallback, and Undo pass.');
 // Data-quality review can be paused by issue, not globally. Fictional numbers only.
 run(`closeModal();state=seed();state.serviceDate='2099-12-22';state.shift={start:null,end:null};
 state.trips=ManifestImport.parse(initialText.replace('ALEX EXAMPLE','TAYLOR TEST').replace('JAMIE SAMPLE','CASEY EXAMPLE')).rows.map((row,i)=>ManifestImport.newTrip(row,'F-00'+(i+1)));
 state.trips=state.trips.slice(0,1);state.selected='F-001';
 contactRoster.loadSheet('Rider Reference,Full Name,First Name,Last Initial,Phone Number,Verified On,Entered Phone\\nTEST-REVIEW,Taylor Test,Taylor,T,631-555-0151,2026-12-07,631-555-0152');
 render();contactRoster.promptPhoneCheck(true);`);
 assert.match(ids.modalRoot.innerHTML,/Review phone types/);
 assert.match(ids.modalRoot.innerHTML,/Don’t remind me about this issue/);
 assert.equal(run('contactRoster.resolve(state.trips[0]).phone'),'+16315550151','Verified primary remains available while phone types need review');
 ids.dayPhoneMute0.onclick();
 assert.ok(ids.modalRoot.hidden,'Muting the only automatic reminder closes the review');
 run("state.serviceDate='2099-12-23';contactRoster.promptPhoneCheck(true)");
 assert.ok(ids.modalRoot.hidden,'The exact same issue stays muted across days');
 ids.dayPhoneCheck.onclick();
 assert.match(ids.modalRoot.innerHTML,/Resume reminders for this issue/);
 assert.match(ids.modalRoot.innerHTML,/Review phone types/);
 ids.dayPhoneMute0.onclick();
 assert.match(ids.modalRoot.innerHTML,/Don’t remind me about this issue/);
 ids.dayPhoneMute0.onclick();
 run("closeModal();state.shift.start=400;state.serviceDate='2099-12-24';");
 run(`contactRoster.loadSheet('Rider Reference,Full Name,First Name,Last Initial,Phone Number,Verified On,Entered Phone\\nTEST-REVIEW,Taylor Test,Taylor,T,631-555-0151,2026-12-07,631-555-0153');render();contactRoster.promptPhoneCheck(true)`);
 assert.ok(ids.modalRoot.hidden,'Never interrupt an active shift with an automatic review');
 run('state.shift.start=null;contactRoster.promptPhoneCheck(true)');
 assert.match(ids.modalRoot.innerHTML,/Review phone types/,'A changed number creates a new review issue');
 assert.doesNotMatch(ids.modalRoot.innerHTML,/Resume reminders for this issue/);
 assert.equal(run('contactRoster.resolve(state.trips[0]).phone'),'+16315550151');
 console.log('Contact review prompts honor per-issue dismissal, manual resume, changed numbers, verified-primary protection and active-shift suppression.');


})().catch(error=>{console.error(error);process.exitCode=1;});

