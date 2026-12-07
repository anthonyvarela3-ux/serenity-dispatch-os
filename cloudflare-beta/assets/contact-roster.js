'use strict';

contactRoster=(()=>{
  const key=STORE+'_contact_roster_v1';
  const status=$('contactRosterStatus');
  const picker=$('contactRosterFile');
  const label=contact=>contact.fullName||contact.firstName+(contact.lastInitial?' '+contact.lastInitial+'.':'');
  const nameKey=value=>String(value??'').normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
  function contactNameKey(value){
    const [name,afterComma]=nameKey(value).split(',',2).map(part=>part.trim());
    if(!afterComma)return name;
    return /^(?:jr\.?|sr\.?|ii|iii|iv|v)$/.test(afterComma)?name+' '+afterComma:afterComma+' '+name;
  }
  function fullNameKey(value){
    const name=contactNameKey(value),parts=name.split(' ');
    return parts.length>1&&[parts[0],parts.at(-1)].every(part=>(part.match(/\p{L}/gu)?.length??0)>1)?name:'';
  }
  let contacts=new Map();
  let readSequence=0;

  function load(){
    const raw=localStorage.getItem(key);
    if(!raw)return new Map();
    const records=JSON.parse(raw);
    if(!Array.isArray(records))throw Error('The saved roster could not be read.');
    return new Map(records.map(record=>[record.reference,record]));
  }
  function renderStatus(){
    status.textContent=contacts.size
      ? contacts.size+' contacts saved in this browser.'
      : 'Choose a roster CSV saved on this iPad.';
  }
  function reload(){
    try{contacts=load();renderStatus();}
    catch{status.textContent='The saved roster could not be read. Your current contact view was kept.';}
  }
  function write(next){
    localStorage.setItem(key,JSON.stringify([...next.values()]));
    contacts=next;
    renderStatus();
  }

  function csvRows(text){
    const rows=[];
    let row=[],field='',quoted=false,closed=false;
    for(let i=0;i<text.length;i++){
      const char=text[i];
      if(quoted){
        if(char==='"'){
          if(text[i+1]==='"'){field+='"';i++;}
          else {quoted=false;closed=true;}
        }else field+=char;
        continue;
      }
      if(char===','||char==='\n'||char==='\r'){
        row.push(field.trim());field='';closed=false;
        if(char===',')continue;
        if(char==='\r'&&text[i+1]==='\n')i++;
        if(row.some(Boolean))rows.push(row);
        row=[];
      }else if(char==='"'&&!field&&!closed)quoted=true;
      else if(closed||char==='"')throw Error('Check the formatting of the CSV.');
      else field+=char;
    }
    if(quoted)throw Error('Check the formatting of the CSV.');
    row.push(field.trim());
    if(row.some(Boolean))rows.push(row);
    return rows;
  }

  function parse(text){
    const [header=[],...rows]=csvRows(text.replace(/^\uFEFF/,''));
    const columns=header.map(value=>value.toLowerCase());
    const legacyFields=['rider reference','first name','last initial','phone number','verified on'];
    const fields=[...legacyFields,'full name','notes','name aliases','saved routes'];
    const fullNames=columns.includes('full name');
    if((!fullNames&&!legacyFields.every(name=>columns.includes(name)))||
      fields.some(name=>columns.indexOf(name)!==columns.lastIndexOf(name))){
      throw Error('Use the contact roster template or a CSV with a Full Name column.');
    }
    if(!rows.length||rows.length>2000)throw Error('Use a roster with 1 to 2,000 contact rows.');
    const references=new Set(),namesWithoutReference=new Set();
    const indices=fields.map(name=>columns.indexOf(name));
    return rows.map((row,i)=>{
      const [reference,firstName,rawInitial,rawPhone,verifiedOn,fullName,notes,aliases,routeText]=indices.map(index=>row[index]??'');
      const lastInitial=(rawInitial.replace(/\.$/,'')||(fullName?[...fullName.split(/\s+/).at(-1)][0]:'')).toUpperCase();
      const phone=messagePhone(rawPhone);
      const fullKey=fullNameKey(fullName);
      const importedNames=aliases?aliases.split('|').map(fullNameKey):undefined;
      const date=new Date(verifiedOn+'T00:00:00Z');
      const validDate=/^\d{4}-\d{2}-\d{2}$/.test(verifiedOn)&&
        Number.isFinite(+date)&&date.toISOString().slice(0,10)===verifiedOn&&verifiedOn<=localServiceDate();
      if((reference&&!validRiderReference(reference))||(!fullKey&&(!reference||!firstName))||
        (fullName&&!fullKey)||fullName.length>160||firstName.length>80||notes.length>2000||
        importedNames?.some(name=>!name||name.length>160)||
        (lastInitial&&!/^\p{L}$/u.test(lastInitial))||(rawPhone&&!phone)||(verifiedOn&&(!phone||!validDate))){
        throw Error('Check the name, phone, verification date or notes in contact row '+(i+1)+'.');
      }
      const nameAndPhone=JSON.stringify([fullKey,phone]);
      if(reference&&references.has(reference))throw Error('Duplicate rider reference in contact row '+(i+1)+'.');
      if(!reference&&namesWithoutReference.has(nameAndPhone))throw Error('Duplicate name and phone in contact row '+(i+1)+'.');
      if(reference)references.add(reference);
      else namesWithoutReference.add(nameAndPhone);
      let savedRoutes;
      if(routeText){
        try{
          const routes=JSON.parse(routeText);
          if(!Array.isArray(routes)||routes.length>100)throw Error();
          savedRoutes=routes.map(ManifestImport.savedCustomerRoute);
          if(savedRoutes.some(route=>!route))throw Error();
        }catch{throw Error('Check the saved routes in contact row '+(i+1)+'.');}
      }
      return {reference,firstName:firstName||fullName.split(/\s+/)[0],lastInitial,phone,verifiedOn,fullName,notes,
        ...(importedNames?{importedNames}:{}),...(savedRoutes?{savedRoutes}:{})};
    });
  }

  function recordedName(entry,name){
    return fullNameKey(entry.fullName)===name||
      entry.confirmedNames?.some(alias=>fullNameKey(alias)===name)||
      entry.importedNames?.some(alias=>fullNameKey(alias)===name);
  }

  function contradictsRider(entry,rawName){
    const full=fullNameKey(rawName);
    if(full){
      if(fullNameKey(entry.fullName)===full)return false;
      if([...contacts.values()].some(other=>fullNameKey(other.fullName)===full))return true;
      if(recordedName(entry,full))return false;
      if(fullNameKey(entry.fullName))return true;
    }
    const parts=contactNameKey(rawName).match(/[\p{L}'’-]+/gu)??[];
    if(!parts.length)return false;
    const first=nameKey(entry.firstName)||contactNameKey(entry.fullName).split(' ')[0];
    const last=nameKey(entry.lastInitial)||contactNameKey(entry.fullName).split(' ').at(-1)?.[0];
    return !!(first&&(parts[0].length===1?first[0]!==parts[0]:first!==parts[0])||
      last&&parts.length>1&&parts.at(-1)[0]!==last);
  }

  function match(trip){
    if(trip?.skipRosterMatch)return {entry:null,candidates:[]};
    const rawName=trip?.riderName||trip?.who;
    const name=fullNameKey(rawName);
    if(trip?.riderReference){
      const entry=contacts.get(trip.riderReference);
      if(entry&&contradictsRider(entry,rawName)){
        const candidates=name?[...contacts.values()].filter(other=>fullNameKey(other.fullName)===name):[];
        return {entry:null,candidates,conflict:true};
      }
      return {entry,candidates:[]};
    }
    if(!name){
      const first=nameKey(rawName);
      const candidates=/^[\p{L}'’-]{2,}$/u.test(first)?
        [...contacts.values()].filter(entry=>nameKey(entry.firstName)===first):[];
      return {entry:null,candidates};
    }
    const exact=[...contacts.values()].filter(entry=>fullNameKey(entry.fullName)===name);
    const matches=exact.length?exact:[...contacts.values()].filter(entry=>recordedName(entry,name));
    if(matches.length)return {entry:matches.length===1?matches[0]:null,candidates:matches};
    const parts=name.split(' ');
    const candidates=[...contacts.values()].filter(entry=>!entry.fullName&&!entry.confirmedNames?.length&&
      nameKey(entry.firstName)===parts[0]&&nameKey(entry.lastInitial)===[...parts.at(-1)][0]);
    return {entry:null,candidates};
  }

  function hint(trip){
    const {entry,candidates,conflict}=match(trip);
    if(conflict)return 'Saved contact does not match this rider. Review the link in Customer.';
    if(entry)return entry.phone||entry.notes?'Saved customer details will fill this run.':'Saved customer found. A phone number is still needed.';
    if(candidates.length)return 'Confirm the roster contact in Customer before using saved details.';
    return '';
  }

  function routeIdentity(trip){
    return match(trip).entry?.reference;
  }

  function savedRoutes(){
    return [...contacts.values()].flatMap(entry=>(entry.savedRoutes??[]).map(route=>({
      ...route,riderReference:entry.reference,riderName:label(entry),
    })));
  }
  function customerNotes(entry,trip,date){
    const route=entry.savedRoutes?.filter(record=>record.notes&&record.serviceDate<date&&
      nameKey(record.pickupArea)===nameKey(trip.pickupArea)&&nameKey(record.dropArea)===nameKey(trip.dropArea))
      .sort((a,b)=>b.serviceDate.localeCompare(a.serviceDate))[0];
    return [...new Set([entry.notes,route?.notes].filter(Boolean))].join('\n');
  }

  function resolve(trip){
    const {entry,candidates,conflict}=match(trip);
    const snapshot=trip?.customerDetails;
    const attached=snapshot&&!trip.skipRosterMatch&&!candidates.length&&
      snapshot.riderName===nameKey(trip.riderName||trip.who)&&
      (!trip.riderReference||trip.riderReference===snapshot.reference)?snapshot:null;
    if(conflict||(!entry&&attached&&contradictsRider({fullName:attached.name},trip.riderName||trip.who)))
      return {name:'',phone:null,verified:false,notes:'',linked:false,conflict:true,
        label:'Phone hidden because the saved contact does not match this rider. Review the link in Customer.'};
    const data=entry??attached;
    const saved=messagePhone(trip?.phone);
    const manifest=messagePhone(trip?.manifestPhone);
    const name=entry?label(entry):attached?.name??'';
    const rosterPhone=messagePhone(data?.phone);
    const verified=!!(data?.verifiedOn&&rosterPhone||saved);
    const phone=(data?.verifiedOn?rosterPhone:saved)??saved??rosterPhone??manifest;
    const mismatch=!!(verified&&manifest&&manifest!==phone);
    const details=[];
    if(name)details.push(name);
    if(data?.verifiedOn&&rosterPhone)details.push('Roster number verified '+data.verifiedOn+'.');
    else if(saved)details.push('Number verified for this run.');
    else if(rosterPhone)details.push('Roster number unverified.');
    else if(manifest)details.push('Manifest number unverified.');
    else if(entry)details.push('No phone number saved for this customer.');
    else if(!contacts.size)details.push('Load the saved contact sheet to fill in this number.');
    else if(!candidates.length&&!trip?.riderReference)details.push('No saved customer matches this run.');
    if(trip?.riderReference&&!data)details.push('Rider reference is absent from this roster.');
    if(!entry&&candidates.length)details.push('Use Link Saved Customer to confirm this rider.');
    if(mismatch)details.push('Manifest number differs. The verified number is shown.');
    const date=typeof state==='undefined'?localServiceDate():state.serviceDate||localServiceDate();
    const notes=entry?customerNotes(entry,trip,date):attached?.notes??'';
    return {name,phone,verified,notes,linked:!!data,label:details.join(' · ')};
  }

  function fillRuns(trips,serviceDate=localServiceDate()){
    let phones=0,notes=0;
    for(const trip of trips){
      if(trip.outcome||trip.status===6)continue;
      const {entry}=match(trip);
      if(!entry)continue;
      const memo=customerNotes(entry,trip,serviceDate);
      trip.customerDetails={reference:entry.reference,riderName:nameKey(trip.riderName||trip.who),name:label(entry),
        phone:entry.phone,verifiedOn:entry.verifiedOn,notes:memo};
      if(entry.phone)phones++;
      if(memo&&!trip.notes)notes++;
    }
    return phones+' runs with a saved phone number · '+notes+' with saved customer notes';
  }

  function phoneCheck(){
    const groups=new Map();
    let available=0;
    state.trips.forEach((trip,index)=>{
      if(trip.outcome||trip.status!==0)return;
      const {entry,candidates}=matchForPhone(trip);
      const contact=resolve(trip);
      const {conflict}=contact;
      const name=trip.riderName||trip.who;
      const fullName=fullNameKey(name);
      const groupKey=conflict?'run:'+trip.id:entry?'saved:'+entry.reference:trip.riderReference?'reference:'+trip.riderReference:
        fullName&&!trip.skipRosterMatch&&!candidates.length?'name:'+fullName:'run:'+trip.id;
      const group=groups.get(groupKey)??{key:groupKey,name,entry,candidates,conflict,items:[]};
      if(contact.phone)available++;
      group.items.push({trip,index:index+1,contact});
      groups.set(groupKey,group);
    });
    const unresolved=[...groups.values()].filter(group=>group.items.some(({contact})=>!contact.verified));
    const needsCheck=unresolved.filter(group=>group.items.some(({contact})=>!contact.phone||!contact.linked&&!contact.verified)).length;
    return {available,needsCheck,groups:unresolved};
  }

  function updateContactControls(){
    $('linkRider').textContent=contacts.size?'Link Saved Customer':'Load Contact Sheet';
    const button=$('dayPhoneCheck');
    if(!button)return;
    const check=state.serviceDate?phoneCheck():null;
    button.hidden=!check?.groups.length;
    button.classList.toggle('warn',!!check?.needsCheck);
    if(check?.needsCheck)button.textContent='Check phone numbers · '+check.needsCheck+' '+(check.needsCheck===1?'rider':'riders');
    else if(check?.groups.length)button.textContent='Review phone numbers';
  }

  function matchForPhone(trip){
    const {entry,candidates,conflict}=match(trip);
    return {entry,conflict,candidates:!entry&&!conflict&&trip.riderReference?
      match({...trip,riderReference:undefined}).candidates:candidates};
  }

  function saveMasterPhone(trip,entry,phone,fullName){
    const next=load();
    const reference=entry?.reference||trip.riderReference||'LOCAL-'+crypto.randomUUID();
    const saved=next.get(reference);
    if(entry&&(!saved||saved.phone!==entry.phone))throw Error('The saved contact changed. Open the phone check again.');
    if(!entry&&saved)throw Error('This rider is already in the customer database. Choose the saved record.');
    const parts=fullName.split(/\s+/);
    const record=saved??{reference,fullName,firstName:parts[0],lastInitial:[...parts.at(-1)][0]?.toUpperCase()??'',
      generatedReference:!trip.riderReference};
    next.set(reference,{...record,phone,verifiedOn:localServiceDate()});
    write(next);
    return reference;
  }

  function choosePhoneScope(trips,phone,{onSaved,onBack}){
    const trip=trips[0],name=String(trip.riderName||trip.who||'').trim();
    const {entry,candidates}=trip.skipRosterMatch?
      {entry:null,candidates:match({riderName:name}).candidates}:matchForPhone(trip);
    const choices=!entry&&candidates.length?'<div class="field"><label for="phoneSaveContact">Saved customer</label>'+
      '<select id="phoneSaveContact"><option value="">Choose the customer</option>'+candidates.map(record=>
        '<option value="'+esc(record.reference)+'">'+esc(label(record)+(record.phone?' · ends in '+record.phone.slice(-4):''))+'</option>').join('')+
      '</select></div>':'';
    const fullNameField=!entry&&!choices&&!fullNameKey(name)?
      '<div class="field"><label for="phoneSaveName">Full name to save in the database</label><input id="phoneSaveName" autocomplete="off"></div>':'';
    modal('Save this number to your customer database?',
      '<p>'+esc(name||'Rider')+' · '+esc(phone)+'</p><p>Save it for future manifests or use it for '+(trips.length===1?'this run.':'today’s runs.')+'</p>'+
      choices+fullNameField+'<p id="phoneSaveError" role="alert"></p>',
      '<button type="button" class="btn primary" id="phoneSaveMaster">Save to Customer Database</button>'+
      '<button type="button" class="btn" id="phoneSaveToday">'+(trips.length===1?'Use for This Run':'Use for Today’s Runs')+'</button>'+
      '<button type="button" class="btn" id="phoneSaveBack">Back</button>');
    const error=$('phoneSaveError');
    function finish(master){
      try{
        if(!trips.every(item=>state.trips.includes(item)))throw Error('The manifest changed. Open the phone check again.');
        if(master){
          const choice=$('phoneSaveContact');
          let record=choice?contacts.get(choice.value):entry;
          if(choice&&!record)throw Error('Choose the saved customer for this number.');
          const fullName=$('phoneSaveName')?.value.trim()||name;
          if(!record&&!fullNameKey(fullName))throw Error('Enter the rider’s full name to save this number.');
          if(!record&&fullName!==name){
            const lookup=match({riderName:fullName});
            if(!lookup.entry&&lookup.candidates.length)throw Error('Several customers match this name. Link the rider before saving.');
            record=lookup.entry;
          }
          const reference=saveMasterPhone(trip,record,phone,fullName);
          change('Link verified phone to '+trips.map(item=>item.id).join(', '),()=>{
            for(const item of trips){
              item.riderReference=reference;
              delete item.skipRosterMatch;
              delete item.customerDetails;
            }
            fillRuns(trips);
          });
        }else{
          change('Verify phone for '+trips.map(item=>item.id).join(', '),()=>{
            for(const item of trips)item.phone=phone;
          });
        }
        onSaved(master);
      }catch(err){error.textContent=err.message||'The number could not be saved.';}
    }
    $('phoneSaveMaster').onclick=()=>finish(true);
    $('phoneSaveToday').onclick=()=>finish(false);
    $('phoneSaveBack').onclick=onBack;
  }

  function openPhoneCheck(drafts=new Map(),imported=false){
    const {groups,available,needsCheck}=phoneCheck();
    const rosterMissing=!contacts.size;
    const items=groups.map((group,i)=>{
      const runs=group.items.map(item=>item.index).join(', ');
      const numbers=[...new Set(group.items.map(item=>item.contact.phone).filter(Boolean))];
      const runLabel=(group.items.length===1?'Run ':'Runs ')+runs;
      return '<section class="manifest-review-row"><h4>'+esc(group.name||runLabel)+'</h4><p class="small muted">'+esc(runLabel)+'</p>'+
        (group.conflict||group.candidates.length&&!group.entry?
          '<button type="button" class="btn" id="dayPhoneLink'+i+'">Choose saved customer</button>':
          '<div class="field"><label for="dayPhone'+i+'">'+(numbers.length>1?'Different numbers found. Enter the correct number.':
            numbers.length?'Confirm this phone number':'Enter a phone number')+'</label><input type="tel" autocomplete="off" id="dayPhone'+i+'" value="'+
            esc(drafts.get(group.key)??(numbers.length===1?numbers[0]:''))+'"></div><button type="button" class="btn primary" id="dayPhoneSave'+i+'">Save Verified Number</button>'+
          '<p id="dayPhoneError'+i+'" role="alert"></p>')+'</section>';
    }).join('');
    modal('Check phone numbers before your first pickup',
      (rosterMissing?'<p>Load your saved contact sheet to fill in the numbers for this day. Serenity remembers the sheet in this browser.</p>':'')+
      '<div class="field"><label for="dayPhoneRoster">'+(rosterMissing?'Load saved contact sheet (CSV)':'Update saved contact sheet (CSV)')+
      '</label><input type="file" id="dayPhoneRoster" accept=".csv,text/csv"></div><p id="dayPhoneRosterStatus" role="status">'+
      (imported?'Contact sheet loaded.':'')+'</p>'+
      '<p>'+available+' '+(available===1?'run has':'runs have')+' a phone number. '+
      (needsCheck?needsCheck+' '+(needsCheck===1?'rider needs':'riders need')+' a check.':'All pending runs have a number.')+'</p>'+
      (rosterMissing&&!available&&items?'<details><summary>Enter numbers manually</summary>'+items+'</details>':items),
      '<button type="button" class="btn" id="closeModal">'+(needsCheck?'Done for now':'Done')+'</button>');
    $('dayPhoneRoster').onchange=async event=>{
      const input=event.target;
      const file=input.files[0];
      input.value='';
      if(!file)return;
      const result=await importRoster(file);
      if($('dayPhoneRoster')!==input)return;
      if(result.ok)openPhoneCheck(new Map(),true);
      else $('dayPhoneRosterStatus').textContent=result.message;
    };
    groups.forEach((group,i)=>{
      const link=$('dayPhoneLink'+i);
      if(link){
        link.onclick=()=>{
          closeModal();
          state.selected=group.items[0].trip.id;
          selectedTab='customer';
          render();
          $('linkRider').onclick();
        };
        return;
      }
      const input=$('dayPhone'+i),error=$('dayPhoneError'+i);
      $('dayPhoneSave'+i).onclick=()=>{
        const phone=messagePhone(input.value);
        if(!phone){error.textContent='Enter a 10-digit US number or an international number beginning with +.';input.focus();return;}
        const current=phoneCheck().groups.find(item=>item.key===group.key);
        if(!current||current.candidates.length&&!current.entry){openPhoneCheck();return;}
        try{
          const remaining=new Map(groups.flatMap((other,index)=>{
            const pendingInput=$('dayPhone'+index);
            return index!==i&&pendingInput?[[other.key,pendingInput.value]]:[];
          }));
          if(current.entry?.phone){
            saveMasterPhone(current.items[0].trip,current.entry,phone,current.name);
            render();
            openPhoneCheck(remaining);
          }else{
            const pending=new Map(remaining).set(group.key,input.value);
            choosePhoneScope(current.items.map(item=>item.trip),phone,{
              onSaved:()=>openPhoneCheck(remaining),
              onBack:()=>openPhoneCheck(pending),
            });
          }
        }catch(err){error.textContent=err.message||'The number could not be saved.';}
      };
    });
  }

  function contactSheetField(){
    return '<div class="field"><label for="customerContactSheet">'+(contacts.size?'Update saved contact sheet (CSV)':'Load saved contact sheet (CSV)')+
      '</label><input type="file" id="customerContactSheet" accept=".csv,text/csv"></div>'+
      '<p id="customerContactSheetStatus" role="status"></p>';
  }

  function bindContactSheet(trip){
    const input=$('customerContactSheet');
    input.onchange=async()=>{
      const file=input.files[0];
      input.value='';
      if(!file)return;
      const result=await importRoster(file);
      if($('customerContactSheet')!==input)return;
      if(result.ok){
        closeModal();
        if(trip===selected()){
          const {phone}=resolve(trip);
          toast(phone?'Contact sheet loaded. Phone number filled in.':'Contact sheet loaded. Check the match for this run.');
        }
      }else $('customerContactSheetStatus').textContent=result.message;
    };
  }

  function promptPhoneCheck(allowPreview=false){
    const date=state.serviceDate;
    if(!date||(!allowPreview&&date!==localServiceDate())||
      state.trips.some(trip=>!trip.outcome&&trip.status>0)||!phoneCheck().needsCheck)return;
    const seenKey=STORE+'_day_phone_check';
    try{
      if(localStorage.getItem(seenKey)===date&&!allowPreview)return;
      if(date===localServiceDate())localStorage.setItem(seenKey,date);
    }catch{}
    openPhoneCheck();
  }

  function loadSheet(contents,preserveLocal=false){
    if(typeof contents!=='string'||contents.length>1024*1024)throw Error('Choose a contact sheet smaller than 1 MB.');
    const next=load();
    const incoming=parse(contents);
    const assigned=new Set(incoming.map(record=>record.reference).filter(Boolean));
    let kept=0;
    let seq=0;
    for(const record of incoming){
      if(!record.reference){
        const name=fullNameKey(record.fullName);
        const existing=[...next.values()].filter(entry=>entry.generatedReference&&fullNameKey(entry.fullName)===name);
        const exact=existing.filter(entry=>entry.phone===record.phone);
        const sameNameCount=incoming.filter(row=>fullNameKey(row.fullName)===name).length;
        const prior=exact.length===1?exact[0]:existing.length===1&&sameNameCount===1?existing[0]:null;
        if(prior&&!assigned.has(prior.reference))record.reference=prior.reference;
        else do{record.reference='LOCAL-'+(++seq);}while(next.has(record.reference)||assigned.has(record.reference));
        record.generatedReference=true;
        assigned.add(record.reference);
      }
      const reference=record.reference;
      const previous=next.get(reference);
      if(previous?.verifiedOn&&(
        !record.verifiedOn||record.verifiedOn<previous.verifiedOn||
        (record.verifiedOn===previous.verifiedOn&&record.phone!==previous.phone)
      )){
        kept++;
        record.phone=previous.phone;
        record.verifiedOn=previous.verifiedOn;
      }
      const samePerson=previous&&(previous.fullName&&record.fullName?
        fullNameKey(previous.fullName)===fullNameKey(record.fullName):
        nameKey(previous.firstName)===nameKey(record.firstName)&&previous.lastInitial===record.lastInitial);
      if(previous&&!samePerson&&previous.verifiedOn)throw Error('A saved verified contact has a different name. Check the roster before importing.');
      next.set(reference,samePerson?{...previous,...record,fullName:record.fullName||previous.fullName,
        notes:preserveLocal?previous.notes??record.notes:record.notes||previous.notes,
        savedRoutes:[...new Map([...(previous.savedRoutes??[]),...(record.savedRoutes??[])].map(route=>[JSON.stringify(route),route])).values()]
          .sort((a,b)=>b.serviceDate.localeCompare(a.serviceDate)).slice(0,100)}:record);
    }
    write(next);
    status.textContent=incoming.length+' contacts read. '+kept+' saved verified numbers kept. '+next.size+' total on this device.';
  }

  async function importRoster(file){
    const current=++readSequence;
    try{
      if(file.size>1024*1024)throw Error('Choose a CSV smaller than 1 MB.');
      const contents=await file.text();
      if(current!==readSequence)return {ok:false,message:''};
      loadSheet(contents);
      render();
      return {ok:true};
    }catch(error){
      const message='Roster unchanged. '+(error.message||'Could not save the file in this browser.');
      if(current===readSequence)status.textContent=message;
      return {ok:false,message};
    }
  }
  picker.onchange=event=>{
    const file=event.target.files[0];
    event.target.value='';
    if(file)return importRoster(file);
  };

  $('linkRider').onclick=()=>{
    const trip=selected();
    if(!trip)return;
    if(!contacts.size){
      modal('Load the saved contact sheet',
        '<p>Choose the saved CSV to fill phone numbers on the current day.</p>'+contactSheetField());
      bindContactSheet(trip);
      return;
    }
    const {entry,candidates}=match(trip);
    const conflicted=resolve(trip).conflict;
    const name=fullNameKey(trip.riderName||trip.who);
    const options=[...new Set([...candidates,...contacts.values()])].map(contact=>'<option value="'+esc(contact.reference)+'">'+
      esc(label(contact)+(contact.phone?' · phone ends in '+contact.phone.slice(-4):''))+'</option>').join('');
    modal('Link saved customer',
      '<p>Choose the saved customer for '+esc(trip.riderName||trip.who)+'.</p>'+
      '<div class="field"><label for="contactReference">Roster contact</label><select id="contactReference">'+
      '<option value="">Choose a customer</option><option value="!none">Use no saved contact for this run</option>'+options+'</select></div>'+
      (name?'<label><input type="checkbox" id="rememberRiderName" '+(!entry&&candidates.length<=1?'checked':'')+'> Remember this name for future imports</label>':'')+
      '<p id="linkRiderError" role="alert"></p>'+contactSheetField(),
      '<button class="btn primary" id="saveContactReference">Save Customer Link</button><button class="btn" id="closeModal">Cancel</button>');
    bindContactSheet(trip);
    $('contactReference').value=entry?.reference||
      (conflicted&&candidates.length===1?candidates[0].reference:trip.skipRosterMatch?'!none':'');
    $('closeModal').onclick=closeModal;
    $('saveContactReference').onclick=()=>{
      const choice=$('contactReference').value;
      if(!choice){$('linkRiderError').textContent='Choose a customer or use no saved contact.';return;}
      const reference=choice==='!none'?'':choice;
      if(!state.trips.includes(trip)||trip!==selected()||(reference&&!contacts.has(reference))){
        closeModal();
        toast('The trip or roster changed. Open the rider link again.');
        return;
      }
      const chosen=contacts.get(reference);
      if(chosen&&contradictsRider(chosen,trip.riderName||trip.who)&&
        (!name||!$('rememberRiderName')?.checked||[...contacts.values()].some(other=>fullNameKey(other.fullName)===name))){
        $('linkRiderError').textContent='Choose the matching rider before using the saved number.';
        return;
      }
      if(reference&&name&&$('rememberRiderName')?.checked){
        try{
          const next=load(),saved=next.get(reference);
          if(!saved)throw Error('The roster changed. Open the customer link again.');
          const names=saved.confirmedNames??[];
          if(!names.includes(name)&&fullNameKey(saved.fullName)!==name){
            next.set(reference,{...saved,confirmedNames:[...names,name]});
            write(next);
          }
        }catch(error){$('linkRiderError').textContent=error.message;return;}
      }
      closeModal();
      change('Update saved customer for '+trip.id,()=>{
        delete trip.customerDetails;
        if(conflicted)trip.phone='';
        if(reference){
          trip.riderReference=reference;
          delete trip.skipRosterMatch;
        }else{
          delete trip.riderReference;
          trip.skipRosterMatch=true;
        }
      });
    };
  };

  function saveVerified(trip,phone){
    const {entry}=match(trip);
    const feedback=$('copyPhoneFeedback');
    if(resolve(trip).conflict){
      feedback.textContent='Link the correct rider before you verify a number for this run.';
      return true;
    }
    if(!phone){
      if(!entry)return false;
      feedback.textContent='Enter a number to verify for this roster contact.';
      return true;
    }
    if(!entry?.phone){
      choosePhoneScope([trip],phone,{
        onSaved:master=>{
          closeModal();
          feedback.textContent=master?'Number saved to the customer database.':'Number saved for this run.';
        },
        onBack:closeModal,
      });
      return true;
    }
    try{
      saveMasterPhone(trip,entry,phone,trip.riderName||trip.who||'');
      render();
      feedback.textContent='Verified number saved to the roster on this device.';
    }catch(error){
      feedback.textContent='Number unchanged. '+error.message;
    }
    return true;
  }

  function saveNote(trip,notes){
    const {entry}=match(trip);
    if(!entry||trip.notes)return false;
    try{
      const next=load(),saved=next.get(entry.reference);
      if(!saved)throw Error('The roster changed. Link this rider again.');
      next.set(saved.reference,{...saved,notes});
      write(next);
      render();
      toast('Customer note saved.');
    }catch(error){toast('Note unchanged. '+error.message);}
    return true;
  }

  reload();
  window.addEventListener('storage',event=>{
    if(event.key===key||event.key===null){reload();render();}
  });
  const button=$('dayPhoneCheck');
  if(button)button.onclick=()=>openPhoneCheck();
  return {resolve,hint,saveVerified,saveNote,updateContactControls,promptPhoneCheck,loadSheet,fillRuns,routeIdentity,savedRoutes};
})();
render();
render();
if(typeof state!=='undefined')contactRoster.promptPhoneCheck();
