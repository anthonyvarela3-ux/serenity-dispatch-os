'use strict';

contactRoster=(()=>{
  const key=STORE+'_contact_roster_v1';
  const status=$('contactRosterStatus');
  const picker=$('contactRosterFile');
  const exportButton=$('exportContactRoster');
  const viewButton=$('viewMasterRoster');
  const draftKey=key+'_phone_drafts';
  const muteKey=key+'_review_mutes_v1';
  const phoneTypes=Object.entries({home:'Home',cell:'Cell',facility:'Facility'});
  const maxRosterSize=4*1024*1024;
  const label=contact=>contact.fullName||contact.firstName+(contact.lastInitial?' '+contact.lastInitial+'.':'');
  const nameKey=value=>String(value??'').normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
  function rosterName(value){
    const name=String(value??'').trim();
    // RoutingBox OCR can append its mixed-case status badge to an uppercase name.
    return name.replace(/^([A-Z][A-Z'’-]+(?:\s+[A-Z][A-Z'’-]+)+)\s+(?:Pending|Tomorrow|Tomorro|Today|Arrived at PU|Arrived at Pickup)$/u,'$1');
  }
  function contactNameKey(value){
    const [name,afterComma]=nameKey(rosterName(value)).split(',',2).map(part=>part.trim());
    const ordered=!afterComma?name:/^(?:jr\.?|sr\.?|ii|iii|iv|v)$/.test(afterComma)?name+' '+afterComma:afterComma+' '+name;
    return ordered.replace(/\b(jr|sr)\.$/,'$1');
  }
  function fullNameKey(value){
    const name=contactNameKey(value),parts=name.split(' ');
    return parts.length>1&&[parts[0],parts.at(-1)].every(part=>(part.match(/\p{L}/gu)?.length??0)>1)?name:'';
  }
  let contacts=new Map();
  let readSequence=0;
  let drafts={};
  try{
    const saved=JSON.parse(localStorage.getItem(draftKey));
    if(saved&&typeof saved==='object'&&!Array.isArray(saved))drafts=saved;
  }catch{}

  function load(){
    const raw=localStorage.getItem(key);
    if(!raw)return new Map();
    const records=JSON.parse(raw);
    if(!Array.isArray(records))throw Error('The saved roster could not be read.');
    return new Map(records.map(record=>[record.reference,record]));
  }
  function rosterNumber(entry){
    if(!entry)return {phone:null,source:''};
    const primary=messagePhone(entry.phone);
    if(primary)return {phone:primary,source:'primary'};
    const entered=messagePhone(entry.enteredPhone);
    if(entered)return {phone:entered,source:'entered'};
    const typed=[...new Set(Object.values(entry.phones??{}).map(messagePhone).filter(Boolean))];
    return typed.length===1?{phone:typed[0],source:'typed'}:{phone:null,source:typed.length>1?'multiple':''};
  }
  function renderStatus(){
    const missing=[...contacts.values()].filter(entry=>!rosterNumber(entry).phone).length;
    const unverified=[...contacts.values()].filter(entry=>entry.enteredPhone||rosterNumber(entry).phone&&!(entry.phone&&entry.verifiedOn)).length;
    status.textContent=contacts.size
      ? contacts.size+' contacts saved in this browser. '+missing+' without a number · '+unverified+' to verify.'
      : 'Choose a roster CSV saved on this iPad.';
    if(exportButton)exportButton.disabled=!contacts.size;
    if(viewButton)viewButton.disabled=!contacts.size;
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
  function rosterLocationIndex(){
    const locations=new Map([...contacts.values()].map(entry=>[
      entry.reference,new Map((entry.locationReports??[]).map(report=>[report.id,report])),
    ]));
    for(const report of addressReportController?.snapshot?.()??[]){
      if(report.clockMode!=='device')continue;
      const reference=report.riderReference||routeIdentity({riderName:report.rider});
      locations.get(reference)?.set(report.id,{...report,riderReference:reference});
    }
    return locations;
  }

  function exportRoster(){
    if(checkpoint()===false){toast('The roster could not be updated. Try downloading it again.');return;}
    if(!contacts.size){toast('Add or import contacts before downloading the master roster.');return;}
    const locations=rosterLocationIndex();
    const cell=value=>{
      const text=String(value??'');
      const safe=/^\s*[=+@-]/.test(text)?"'"+text:text;
      return '"'+safe.replace(/"/g,'""')+'"';
    };
    const rows=[['Rider Reference','First Name','Last Initial','Phone Number','Verified On','Full Name','Name Aliases','Notes','Saved Routes','Entered Phone','Location Reports',
      ...phoneTypes.map(([,title])=>title+' Phone')]];
    for(const entry of contacts.values()){
      const reports=[...locations.get(entry.reference).values()].sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).slice(0,500);
      rows.push([entry.reference,entry.firstName,entry.lastInitial,entry.phone,entry.verifiedOn,rosterName(entry.fullName),
        [...new Set([...(entry.importedNames??[]),...(entry.confirmedNames??[])])].join('|'),
        entry.notes,entry.savedRoutes?.length?JSON.stringify(entry.savedRoutes):'',entry.enteredPhone,
        reports.length?JSON.stringify(reports):'',...phoneTypes.map(([type])=>entry.phones?.[type])]);
    }
    download('Elite_Dispatch_Contact_Roster_'+localServiceDate()+'.csv',
      rows.map(row=>row.map(cell).join(',')).join('\r\n')+'\r\n','text/csv;charset=utf-8');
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
    const fields=[...legacyFields,'full name','notes','name aliases','saved routes','entered phone','location reports',
      ...phoneTypes.map(([type])=>type+' phone')];
    const fullNames=columns.includes('full name');
    if((!fullNames&&!legacyFields.every(name=>columns.includes(name)))||
      fields.some(name=>columns.indexOf(name)!==columns.lastIndexOf(name))){
      throw Error('Use the contact roster template or a CSV with a Full Name column.');
    }
    if(!rows.length||rows.length>2000)throw Error('Use a roster with 1 to 2,000 contact rows.');
    const references=new Set(),namesWithoutReference=new Set();
    const indices=fields.map(name=>columns.indexOf(name));
    return rows.map((row,i)=>{
      const [reference,firstName,rawInitial,rawPhone,verifiedOn,fullName,notes,aliases,routeText,rawEntered,locationText,...typeValues]=indices.map(index=>
        (row[index]??'').replace(/^'(?=\s*[=+@-])/,''));
      const lastInitial=(rawInitial.replace(/\.$/,'')||(fullName?[...fullName.split(/\s+/).at(-1)][0]:'')).toUpperCase();
      const phone=messagePhone(rawPhone);
      const enteredPhone=messagePhone(rawEntered);
      const phones={};
      for(const [index,raw] of typeValues.entries()){
        if(!raw)continue;
        const number=messagePhone(raw);
        if(!number)throw Error('Check the '+phoneTypes[index][1].toLowerCase()+' phone in contact row '+(i+1)+'.');
        phones[phoneTypes[index][0]]=number;
      }
      const fullKey=fullNameKey(fullName);
      const importedNames=aliases?aliases.split('|').map(fullNameKey):undefined;
      const date=new Date(verifiedOn+'T00:00:00Z');
      const validDate=/^\d{4}-\d{2}-\d{2}$/.test(verifiedOn)&&
        Number.isFinite(+date)&&date.toISOString().slice(0,10)===verifiedOn&&verifiedOn<=localServiceDate();
      if((reference&&!validRiderReference(reference))||(!fullKey&&(!reference||!firstName))||
        (fullName&&!fullKey)||fullName.length>160||firstName.length>80||notes.length>2000||
        importedNames?.some(name=>!name||name.length>160)||
        (lastInitial&&!/^\p{L}$/u.test(lastInitial))||(rawPhone&&!phone)||(rawEntered&&!enteredPhone)||(verifiedOn&&(!phone||!validDate))){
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
      let locationReports;
      if(locationText){
        try{
          locationReports=addressReportController.validateBackup(JSON.parse(locationText));
          if(!reference||locationReports.some(report=>report.riderReference!==reference||report.clockMode!=='device'))throw Error();
        }catch{throw Error('Check the saved location reports in contact row '+(i+1)+'.');}
      }
      return {reference,firstName:firstName||fullName.split(/\s+/)[0],lastInitial,phone,verifiedOn,fullName,notes,
        ...(enteredPhone?{enteredPhone}:{}),...(Object.keys(phones).length?{phones}:{}),
        ...(importedNames?{importedNames}:{}),...(savedRoutes?{savedRoutes}:{}),...(locationReports?{locationReports}:{})};
    });
  }

  function recordedName(entry,name){
    const own=fullNameKey(entry.fullName);
    const sharesNamePart=own&&(own.split(' ')[0]===name.split(' ')[0]||own.split(' ').at(-1)===name.split(' ').at(-1));
    return own===name||
      entry.confirmedNames?.some(alias=>fullNameKey(alias)===name)||
      sharesNamePart&&entry.importedNames?.some(alias=>fullNameKey(alias)===name);
  }

  function contradictsRider(entry,rawName,roster=contacts){
    const full=fullNameKey(rawName);
    if(full){
      if(fullNameKey(entry.fullName)===full)return false;
      if([...roster.values()].some(other=>fullNameKey(other.fullName)===full))return true;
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

  function match(trip,roster=contacts){
    if(trip?.skipRosterMatch)return {entry:null,candidates:[]};
    const rawName=trip?.riderName||trip?.who;
    const name=fullNameKey(rawName);
    if(trip?.riderReference){
      const entry=roster.get(trip.riderReference);
      if(entry&&contradictsRider(entry,rawName,roster)){
        const candidates=name?[...roster.values()].filter(other=>fullNameKey(other.fullName)===name):[];
        return {entry:null,candidates,conflict:true};
      }
      return {entry,candidates:[]};
    }
    if(!name){
      const first=nameKey(rawName);
      const candidates=/^[\p{L}'’-]{2,}$/u.test(first)?
        [...roster.values()].filter(entry=>nameKey(entry.firstName)===first):[];
      return {entry:null,candidates};
    }
    const exact=[...roster.values()].filter(entry=>fullNameKey(entry.fullName)===name);
    const matches=exact.length?exact:[...roster.values()].filter(entry=>recordedName(entry,name));
    if(matches.length)return {entry:matches.length===1?matches[0]:null,candidates:matches};
    const unrelatedAliases=[...roster.values()].filter(entry=>entry.importedNames?.some(alias=>fullNameKey(alias)===name));
    if(unrelatedAliases.length)return {entry:null,candidates:unrelatedAliases};
    const parts=name.split(' ');
    const candidates=[...roster.values()].filter(entry=>!entry.fullName&&!entry.confirmedNames?.length&&
      nameKey(entry.firstName)===parts[0]&&nameKey(entry.lastInitial)===[...parts.at(-1)][0]);
    return {entry:null,candidates};
  }

  // Duplicate identifiers are not interchangeable. When every exact full-name
  // record independently agrees on the verified primary phone, we can display
  // that number without choosing a customer record or merging notes/history.
  function agreedVerifiedPhone(trip,candidates){
    if(trip?.skipRosterMatch||trip?.riderReference||candidates.length<2)return null;
    const name=fullNameKey(trip.riderName||trip.who);
    if(!name||candidates.some(entry=>fullNameKey(entry.fullName)!==name))return null;
    const phone=messagePhone(candidates[0].phone);
    if(!phone||candidates.some(entry=>!entry.verifiedOn||messagePhone(entry.phone)!==phone||
      (messagePhone(entry.enteredPhone)&&messagePhone(entry.enteredPhone)!==phone)))return null;
    return phone;
  }

  function hint(trip){
    const {entry,candidates,conflict}=match(trip);
    if(conflict)return 'Saved contact does not match this rider. Review the link in Customer.';
    if(entry){
      const number=rosterNumber(entry);
      return number.phone?(number.source==='primary'&&entry.verifiedOn?'Saved verified number · ends in ':'Saved number needs verification · ends in ')+number.phone.slice(-4):
        number.source==='multiple'?'Multiple saved numbers; choose the primary number in Customer.':'Saved customer found. A phone number is still needed.';
    }
    const agreed=agreedVerifiedPhone(trip,candidates);
    if(agreed)return 'Duplicate records agree on verified number · ends in '+agreed.slice(-4)+' · Review customer link before editing.';
    if(candidates.length)return 'Confirm the roster contact in Customer before using saved details.';
    return '';
  }

  function routeIdentity(trip){
    return match(trip).entry?.reference;
  }

  function recallIdentity(trip){
    const {entry,candidates,conflict}=match(trip);
    if(entry)return 'reference:'+entry.reference;
    if(conflict||candidates.length||trip?.skipRosterMatch||trip?.riderReference)return '';
    const name=fullNameKey(trip?.riderName||trip?.who);
    return name?'name:'+name:'';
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
    const agreed=!data?agreedVerifiedPhone(trip,candidates):null;
    const saved=messagePhone(trip?.phone);
    const manifest=messagePhone(trip?.manifestPhone);
    const name=entry?label(entry):attached?.name??'';
    const number=rosterNumber(data),rosterPhone=agreed??number.phone;
    const rosterVerified=!!(agreed||data?.verifiedOn&&number.source==='primary'&&rosterPhone);
    const verified=!!(rosterVerified||saved);
    const phone=(rosterVerified?rosterPhone:saved)??saved??rosterPhone??manifest;
    const mismatch=!!(verified&&manifest&&manifest!==phone);
    const details=[];
    if(name)details.push(name);
    if(agreed)details.push('Matching duplicate records agree on this verified number. Link the correct customer record before editing saved details.');
    else if(rosterVerified)details.push('Roster number verified '+data.verifiedOn+'.');
    else if(saved)details.push('Number verified for this run.');
    else if(rosterPhone)details.push(number.source==='primary'?'Roster number unverified.':'Saved '+(number.source==='typed'?'Home/Cell/Facility':'entered')+' number; verify before using.');
    else if(number.source==='multiple')details.push('Multiple saved numbers; choose which one to verify as primary.');
    else if(manifest)details.push('Manifest number unverified.');
    else if(entry)details.push('No phone number saved for this customer.');
    else if(!contacts.size)details.push('Load the saved contact sheet to fill in this number.');
    else if(!candidates.length&&!trip?.riderReference)details.push('No saved customer matches this run.');
    if(trip?.riderReference&&!data)details.push('Rider reference is absent from this roster.');
    if(!entry&&candidates.length&&!agreed)details.push('Use Link Saved Customer to confirm this rider.');
    if(mismatch)details.push('Manifest number differs. The verified number is shown.');
    const enteredPhone=messagePhone(entry?.enteredPhone);
    if(enteredPhone)details.push('Entered number saved in the roster. Verify it before using it.');
    const date=typeof state==='undefined'?localServiceDate():state.serviceDate||localServiceDate();
    const notes=entry?customerNotes(entry,trip,date):attached?.notes??'';
    return {name,phone,verified,notes,enteredPhone,linked:!!data,label:details.join(' · ')};
  }

  function importCoverage(trips){
    const counts={total:0,verified:0,unverified:0,missing:0,conflict:0,rosterSize:contacts.size};
    for(const trip of trips){
      if(trip.outcome||trip.status===6)continue;
      counts.total++;
      const contact=resolve(trip),matchResult=match(trip);
      if(contact.conflict||!matchResult.entry&&matchResult.candidates.length&&!agreedVerifiedPhone(trip,matchResult.candidates)){counts.conflict++;continue;}
      if(contact.phone){if(contact.verified)counts.verified++;else counts.unverified++;}
      else counts.missing++;
    }
    return counts;
  }
  function coverageText(trips){
    const c=importCoverage(trips);
    return c.total+' runs · '+c.verified+' verified · '+c.unverified+' saved/unverified · '+c.missing+' number missing'+(c.conflict?' · '+c.conflict+' need customer match':'')+' · '+c.rosterSize+' roster contacts on this device';
  }
  function prepareForImport(){
    // Preserve previously entered numbers and typed fields before the old day is
    // replaced. The checkpoint reloads the latest roster from this origin.
    return checkpoint({onlyWithData:true});
  }
  function fillRuns(trips,serviceDate=localServiceDate()){
    reload();
    let notes=0;
    for(const trip of trips){
      if(trip.outcome||trip.status===6)continue;
      const {entry}=match(trip);
      if(!entry)continue;
      const memo=customerNotes(entry,trip,serviceDate);
      trip.customerDetails={reference:entry.reference,riderName:nameKey(trip.riderName||trip.who),name:label(entry),
        phone:entry.phone,verifiedOn:entry.verifiedOn,enteredPhone:entry.enteredPhone,phones:entry.phones,notes:memo};
      if(memo&&!trip.notes)notes++;
    }
    return coverageText(trips)+' · '+notes+' with saved customer notes';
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
    const unresolved=[...groups.values()].map(group=>{
      const records=group.entry?[group.entry]:group.candidates;
      const typed=new Set(records.flatMap(record=>Object.values(record.phones??{}).map(messagePhone).filter(Boolean)));
      const numbers=[...new Set([...records.flatMap(record=>[record.phone,record.enteredPhone,...Object.values(record.phones??{})]),
        ...group.items.flatMap(({trip,contact})=>[trip.manifestPhone,trip.phone,contact.phone,contact.enteredPhone])].map(messagePhone).filter(Boolean))].sort();
      const unresolved=group.items.some(({contact})=>!contact.verified);
      const ambiguous=group.conflict||group.candidates.length&&!group.entry&&unresolved;
      const untitled=numbers.length>1&&numbers.some(number=>!typed.has(number));
      if(!unresolved&&!untitled)return null;
      const issue=ambiguous?'match':untitled?'types':'number';
      const signature=JSON.stringify([fullNameKey(group.name)||group.key,issue,records.map(record=>record.reference).sort(),numbers,[...typed].sort()]);
      return {...group,issue,signature};
    }).filter(Boolean);
    const needsCheck=unresolved.length;
    return {available,needsCheck,groups:unresolved};
  }

  function reviewMutes(){
    try{const value=JSON.parse(localStorage.getItem(muteKey)||'[]');return new Set(Array.isArray(value)?value.filter(s=>typeof s==='string'):[]);}
    catch{return new Set();}
  }
  function setReviewMute(signature,muted){
    const next=reviewMutes();
    if(muted)next.add(signature);else next.delete(signature);
    try{localStorage.setItem(muteKey,JSON.stringify([...next].slice(-2000)));return true;}
    catch{toast('Could not save your reminder preference.');return false;}
  }

  function updateContactControls(){
    $('linkRider').textContent=contacts.size?'Link Saved Customer':'Load Contact Sheet';
    const button=$('dayPhoneCheck');
    if(!button)return;
    const check=state.serviceDate?phoneCheck():null;
    button.hidden=false;
    button.classList.toggle('warn',!!check?.needsCheck);
    if(check?.needsCheck)button.textContent='Check phone numbers · '+check.needsCheck+' '+(check.needsCheck===1?'rider':'riders');
    else button.textContent='Contact Sheet';
  }

  function matchForPhone(trip){
    const {entry,candidates,conflict}=match(trip);
    return {entry,conflict,candidates:!entry&&!conflict&&trip.riderReference?
      match({...trip,riderReference:undefined}).candidates:candidates};
  }

  function newContact(trip,fullName){
    const supplied=validRiderReference(trip.riderReference)?trip.riderReference:'';
    fullName=rosterName(fullName);
    const parts=fullName.split(/\s+/);
    return {reference:supplied||'LOCAL-'+crypto.randomUUID(),fullName,firstName:parts[0],
      lastInitial:[...parts.at(-1)][0]?.toUpperCase()??'',generatedReference:!supplied};
  }

  function pendingKey(trip){
    return JSON.stringify([state.serviceDate||localServiceDate(),trip.id,contactNameKey(trip.riderName||trip.who)]);
  }
  function saveDrafts(){
    localStorage.setItem(draftKey,JSON.stringify(drafts));
  }
  function phoneDraft(trip,value){
    const pending=pendingKey(trip),phone=messagePhone(value);
    if(phone)drafts[pending]={phone,at:Date.now()};
    else delete drafts[pending];
    try{saveDrafts();}catch{}
  }
  function phoneInput(trip,contact){
    return (trip?drafts[pendingKey(trip)]?.phone:null)??contact.enteredPhone??contact.phone??'';
  }
  const typedKey=(trip,type)=>pendingKey(trip)+':'+type;
  function phoneTypeFields(trip){
    const {entry}=match(trip);
    for(const [type,title] of phoneTypes){
      const input=$('phoneType'+title);
      if(!input)continue;
      input.value=(trip?drafts[typedKey(trip,type)]?.value:undefined)??entry?.phones?.[type]??'';
      input.disabled=!trip;
    }
    if($('savePhoneTypes'))$('savePhoneTypes').disabled=!trip;
    if($('phoneTypeFeedback'))$('phoneTypeFeedback').textContent='';
  }
  function rosterTarget(trip,next){
    const {entry,candidates,conflict}=match(trip,next);
    const name=trip.riderName||trip.who;
    const matchByName=!entry&&trip.riderReference&&match({riderName:name},next).candidates.length;
    const blocked=conflict||resolve(trip).conflict||
      (!entry&&(candidates.length||trip.skipRosterMatch||matchByName||!fullNameKey(name)));
    return {entry,name,blocked};
  }
  function setTypedPhone(record,type,phone,at){
    record.phones={...record.phones};
    if(phone)record.phones[type]=phone;
    else delete record.phones[type];
    record.phoneTypeSavedAt={...record.phoneTypeSavedAt,[type]:at};
  }
  function savePhoneTypes(trip){
    const feedback=$('phoneTypeFeedback');
    try{
      const next=load(), {entry,name,blocked}=rosterTarget(trip,next);
      if(blocked)throw Error('Link the correct customer before saving phone types.');
      const record={...(entry??newContact(trip,name))}, savedDrafts=[];
      for(const [type,title] of phoneTypes){
        const key=typedKey(trip,type);
        const draft=drafts[key];
        // Keep fields this driver did not edit if the roster was updated in another tab.
        if(!draft)continue;
        const raw=draft.value.trim(), phone=messagePhone(raw);
        if(raw&&!phone)throw Error('Enter a valid '+title.toLowerCase()+' phone number.');
        if(draft.at>=(record.phoneTypeSavedAt?.[type]??0))setTypedPhone(record,type,phone,draft.at);
        savedDrafts.push(key);
      }
      if(savedDrafts.length){
        next.set(record.reference,record);
        write(next);
        for(const key of savedDrafts)delete drafts[key];
        try{saveDrafts();}catch{}
        render();
      }
      feedback.textContent=savedDrafts.length?'Phone types saved.':'Phone types are up to date.';
    }catch(error){feedback.textContent=error.message||'Could not save the phone types.';}
  }
  function checkpoint({onlyWithData=false}={}){
    const feedback=$('rosterCheckpointStatus');
    if(!Array.isArray(state.trips)||!feedback)return;
    try{
      const next=load(), savedDrafts=[];
      let added=0, updated=0, unresolved=0;
      for(const trip of state.trips){
        const draftId=pendingKey(trip);
        const draft=drafts[draftId],entered=messagePhone(draft?.phone);
        const {entry,name,blocked}=rosterTarget(trip,next);
        const typed=phoneTypes.flatMap(([type])=>{
          const key=typedKey(trip,type), draft=drafts[key], phone=messagePhone(draft?.value);
          return phone?[{type,key,phone,at:draft.at}]:[];
        });
        if(blocked){
          unresolved+=Number(Boolean(entered))+typed.length;
          continue;
        }
        const record={...(entry??newContact(trip,name))};
        const legacy=messagePhone(trip.phone);
        if(onlyWithData&&!entry&&!legacy&&!entered&&!typed.length)continue;
        if(!record.verifiedOn&&legacy){
          record.phone=legacy;
          record.verifiedOn=localServiceDate();
        }
        if(entered){
          if(draft.at>=(record.enteredAt??0)){
            if(entered!==record.phone)record.enteredPhone=entered;
            else delete record.enteredPhone;
            record.enteredAt=draft.at;
          }
          savedDrafts.push(draftId);
        }
        for(const {type,key,phone,at} of typed){
          if(at>=(record.phoneTypeSavedAt?.[type]??0))setTypedPhone(record,type,phone,at);
          savedDrafts.push(key);
        }
        if(!entry)added++;
        else if(record.phone!==entry.phone||record.enteredPhone!==entry.enteredPhone||
          record.enteredAt!==entry.enteredAt||record.verifiedOn!==entry.verifiedOn||
          record.phoneTypeSavedAt!==entry.phoneTypeSavedAt)updated++;
        next.set(record.reference,record);
      }
      if(added||updated)write(next);
      else{contacts=next;renderStatus();}
      if(savedDrafts.length){
        for(const id of savedDrafts)delete drafts[id];
        saveDrafts();
      }
      feedback.textContent=unresolved?unresolved+' entered numbers need a customer match. Open the ride and use Link Saved Customer.':
        added||updated?'Master roster updated on this device.':'Master roster is up to date on this device.';
      return true;
    }catch{
      feedback.textContent='Could not finish updating the master roster. Your ride data was kept.';
      return false;
    }
  }

  function viewMasterRoster(){
    const locations=rosterLocationIndex();
    const cell=value=>'<td>'+esc(value||'—')+'</td>';
    const rows=[...contacts.values()].sort((a,b)=>label(a).localeCompare(label(b))).map(entry=>{
      const phone=entry.phone?(entry.verifiedOn?entry.phone:entry.phone+' (unverified)'):'';
      const history=[entry.notes,...(entry.savedRoutes??[]).map(route=>route.notes)].filter(Boolean);
      const reports=[...locations.get(entry.reference).values()].flatMap(report=>{
        const details=[report.proposedAddress,report.notes].filter(Boolean).join(' · ');
        return [(report.endpoint==='pickup'?'Pickup':'Drop-off')+' · '+report.issue+(details?' · '+details:'')];
      });
      return '<tr><th scope="row">'+esc(label(entry))+'</th>'+cell(phone)+cell(entry.verifiedOn)+
        cell(entry.enteredPhone)+phoneTypes.map(([type])=>cell(entry.phones?.[type])).join('')+
        cell([...new Set(history)].join('\n'))+
        cell([...new Set(reports)].join('\n'))+'</tr>';
    });
    modal('Master Customer Roster',
      '<p>'+rows.length+' customers saved on this device.</p><div class="master-roster-table"><table>'+
      '<thead><tr><th>Customer</th><th>Phone</th><th>Verified on</th><th>Entered · Verify before use</th>'+
      phoneTypes.map(([,title])=>'<th>'+title+'</th>').join('')+'<th>Notes</th><th>Location corrections</th></tr></thead>'+
      '<tbody>'+rows.join('')+'</tbody></table></div>',
      '<button type="button" class="btn" id="closeModal">Close</button>');
    $('closeModal').onclick=closeModal;
  }

  function saveMasterPhone(trip,entry,phone,fullName){
    const next=load();
    const record=entry?next.get(entry.reference):newContact(trip,fullName);
    if(entry&&(!record||record.phone!==entry.phone))throw Error('The saved contact changed. Open the phone check again.');
    if(!entry&&next.has(record.reference))throw Error('This rider is already in the customer database. Choose the saved record.');
    const verified={...record,phone,verifiedOn:localServiceDate()};
    delete verified.enteredPhone;
    verified.enteredAt=Date.now();
    next.set(record.reference,verified);
    write(next);
    delete drafts[pendingKey(trip)];
    try{saveDrafts();}catch{}
    return record.reference;
  }

  function confirmRosterPhone(trips,phone,{onSaved,onBack}){
    const trip=trips[0],name=rosterName(trip.riderName||trip.who);
    const {entry,candidates}=trip.skipRosterMatch?
      {entry:null,candidates:match({riderName:name}).candidates}:matchForPhone(trip);
    const choices=!entry&&candidates.length?'<div class="field"><label for="phoneSaveContact">Saved customer</label>'+
      '<select id="phoneSaveContact"><option value="">Choose the customer</option>'+candidates.map(record=>
        '<option value="'+esc(record.reference)+'">'+esc(label(record)+(record.phone?' · ends in '+record.phone.slice(-4):''))+'</option>').join('')+
      '</select></div>':'';
    const fullNameField=!entry&&!choices&&!fullNameKey(name)?
      '<div class="field"><label for="phoneSaveName">Full name to save in the database</label><input id="phoneSaveName" autocomplete="off"></div>':'';
    modal('Save verified phone number',
      '<p>'+esc(name||'Rider')+' · '+esc(phone)+'</p><p>Use this number today and save it to the roster in this browser for future manifests.</p>'+
      choices+fullNameField+'<p id="phoneSaveError" role="alert"></p>',
      '<button type="button" class="btn primary" id="phoneSaveMaster">Save and Use Today</button>'+
      '<button type="button" class="btn" id="phoneSaveBack">Back</button>');
    const error=$('phoneSaveError');
    function finish(){
      try{
        if(!trips.every(item=>state.trips.includes(item)))throw Error('The manifest changed. Open the phone check again.');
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
        const identity=record??{fullName};
        if(trips.some(item=>contradictsRider(identity,item.riderName||item.who)))
          throw Error('The name does not match this rider. Confirm the correct customer first.');
        const reference=saveMasterPhone(trip,record,phone,fullName);
        change('Link verified phone to '+trips.map(item=>item.id).join(', '),()=>{
          for(const item of trips){
            item.riderReference=reference;
            delete item.skipRosterMatch;
            delete item.customerDetails;
          }
          fillRuns(trips);
        });
        for(const item of trips)delete drafts[pendingKey(item)];
        try{saveDrafts();}catch{}
        for(const item of trips)if(item.noteAwaitingCustomer&&item.notes?.trim())saveNote(item,item.notes);
        onSaved();
      }catch(err){error.textContent=err.message||'The number could not be saved.';}
    }
    $('phoneSaveMaster').onclick=finish;
    $('phoneSaveBack').onclick=onBack;
  }

  function openPhoneCheck(drafts=new Map(),imported=false,automatic=false){
    const check=phoneCheck(),mutes=reviewMutes();
    const groups=automatic?check.groups.filter(group=>!mutes.has(group.signature)):check.groups;
    const {available}=check,needsCheck=groups.length;
    if(automatic&&!needsCheck){closeModal();return;}
    const rosterMissing=!contacts.size;
    const items=groups.map((group,i)=>{
      const runs=group.items.map(item=>item.index).join(', ');
      const numbers=[...new Set(group.items.map(item=>item.contact.phone).filter(Boolean))];
      const runLabel=(group.items.length===1?'Run ':'Runs ')+runs;
      const muted=mutes.has(group.signature);
      return '<section class="manifest-review-row"><h4>'+esc(group.name||runLabel)+'</h4><p class="small muted">'+esc(runLabel)+'</p>'+
        (group.issue==='match'?
          '<p class="notice">Saved customer records need review. No disputed number will be selected automatically.</p><button type="button" class="btn" id="dayPhoneLink'+i+'">Choose saved customer</button>':
          group.issue==='types'?'<p class="notice">Different numbers found; identify Home, Cell or Facility and verify the preferred number.</p><button type="button" class="btn" id="dayPhoneTypes'+i+'">Review phone types</button>':
          '<div class="field"><label for="dayPhone'+i+'">'+(numbers.length>1?'Different numbers found. Enter the correct number.':
            numbers.length?'Confirm this phone number':'Enter a phone number')+'</label><input type="tel" autocomplete="off" id="dayPhone'+i+'" value="'+
            esc(drafts.get(group.key)??(numbers.length<=1?phoneInput(group.items[0].trip,group.items[0].contact):''))+'"></div><button type="button" class="btn primary" id="dayPhoneSave'+i+'">Save Verified Number</button>'+
          '<p id="dayPhoneError'+i+'" role="alert"></p>')+
        '<button type="button" class="btn" id="dayPhoneMute'+i+'">'+(muted?'Resume reminders for this issue':'Don’t remind me about this issue')+'</button>'+(muted?'<p class="small muted">Reminder paused. Review remains available; disputed numbers are still protected.</p>':'')+'</section>';
    }).join('');
    modal('Check phone numbers before your first pickup',
      (rosterMissing?'<p>Load your saved contact sheet to fill in the numbers for this day. ADS remembers the sheet in this browser.</p>':'')+
      '<div class="field"><label for="dayPhoneRoster">'+(rosterMissing?'Load saved contact sheet (CSV)':'Update saved contact sheet (CSV)')+
      '</label><input type="file" id="dayPhoneRoster" accept=".csv,text/csv"></div><p id="dayPhoneRosterStatus" role="status">'+
      (imported?'Contact sheet loaded.':'')+'</p>'+
      '<p>'+available+' '+(available===1?'run has':'runs have')+' a phone number. '+
      (needsCheck?needsCheck+' '+(needsCheck===1?'rider needs':'riders need')+' a check.':'All pending runs have a number.')+'</p>'+
      (rosterMissing&&!available&&items?'<details><summary>Enter numbers manually</summary>'+items+'</details>':items),
      '<button type="button" class="btn primary" id="downloadMorningRoster">Download Master Roster</button>'+
      '<button type="button" class="btn" id="closeModal">'+(needsCheck?'Done for now':'Done')+'</button>');
    $('downloadMorningRoster').onclick=exportRoster;
    $('dayPhoneRoster').onchange=async event=>{
      const input=event.target;
      const file=input.files[0];
      input.value='';
      if(!file)return;
      const result=await importRoster(file,true);
      if($('dayPhoneRoster')!==input)return;
      if(result.ok)openPhoneCheck(new Map(),true,automatic);
      else $('dayPhoneRosterStatus').textContent=result.message;
    };
    groups.forEach((group,i)=>{
      const mute=$('dayPhoneMute'+i);
      if(mute)mute.onclick=()=>{
        const remaining=new Map(groups.flatMap((item,index)=>{const input=$('dayPhone'+index);return input?[[item.key,input.value]]:[]}));
        if(setReviewMute(group.signature,!reviewMutes().has(group.signature)))openPhoneCheck(remaining,false,automatic);
      };
      const types=$('dayPhoneTypes'+i);
      if(types){
        types.onclick=()=>{closeModal();state.selected=group.items[0].trip.id;selectedTab='customer';render();};
        return;
      }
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
      input.oninput=()=>phoneDraft(group.items[0].trip,input.value);
      $('dayPhoneSave'+i).onclick=()=>{
        const phone=messagePhone(input.value);
        if(!phone){error.textContent='Enter a 10-digit US number or an international number beginning with +.';input.focus();return;}
        const current=phoneCheck().groups.find(item=>item.key===group.key);
        if(!current||current.candidates.length&&!current.entry){openPhoneCheck(new Map(),false,automatic);return;}
        try{
          const remaining=new Map(groups.flatMap((other,index)=>{
            const pendingInput=$('dayPhone'+index);
            return index!==i&&pendingInput?[[other.key,pendingInput.value]]:[];
          }));
          if(current.entry){
            saveMasterPhone(current.items[0].trip,current.entry,phone,current.name);
            render();
            openPhoneCheck(remaining,false,automatic);
          }else{
            const pending=new Map(remaining).set(group.key,input.value);
            confirmRosterPhone(current.items.map(item=>item.trip),phone,{
              onSaved:()=>openPhoneCheck(remaining,false,automatic),
              onBack:()=>openPhoneCheck(pending,false,automatic),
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
      (typeof workClockRunning!=='undefined'&&workClockRunning)||
      (state.shift?.start!=null&&state.shift?.end==null)||
      state.trips.some(trip=>!trip.outcome&&trip.status>0))return;
    const mutes=reviewMutes();
    const signatures=phoneCheck().groups.filter(group=>!mutes.has(group.signature)).map(group=>group.signature);
    if(!signatures.length)return;
    const seenKey=STORE+'_day_phone_check';
    try{
      const raw=localStorage.getItem(seenKey);
      const seen=raw?.startsWith('{')?JSON.parse(raw):null;
      if(seen?.date===date&&signatures.every(sig=>seen.signatures?.includes(sig)))return;
      localStorage.setItem(seenKey,JSON.stringify({date,signatures:[...new Set([...(seen?.date===date?seen.signatures??[]:[]),...signatures])]}));
    }catch{}
    openPhoneCheck(new Map(),false,true);
  }

  function loadSheet(contents,preserveLocal=false){
    if(typeof contents!=='string'||contents.length>maxRosterSize)throw Error('Choose a contact sheet smaller than 4 MB.');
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
        phones:preserveLocal?{...record.phones,...previous.phones}:{...previous.phones,...record.phones},
        ...(preserveLocal&&previous.enteredAt?{enteredPhone:previous.enteredPhone}:{}),
        locationReports:[...new Map([...(record.locationReports??[]),...(previous.locationReports??[])].map(report=>[report.id,report])).values()]
          .sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).slice(0,500),
        savedRoutes:[...new Map([...(previous.savedRoutes??[]),...(record.savedRoutes??[])].map(route=>[JSON.stringify(route),route])).values()]
          .sort((a,b)=>b.serviceDate.localeCompare(a.serviceDate)).slice(0,100)}:record);
    }
    write(next);
    status.textContent=incoming.length+' contacts read. '+kept+' saved verified numbers kept. '+next.size+' total. '+status.textContent;
  }

  async function importRoster(file,preserveLocal=false){
    const current=++readSequence;
    try{
      if(file.size>maxRosterSize)throw Error('Choose a CSV smaller than 4 MB.');
      const contents=await file.text();
      if(current!==readSequence)return {ok:false,message:''};
      loadSheet(contents,preserveLocal);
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
      if(reference&&trip.noteAwaitingCustomer&&trip.notes?.trim())saveNote(trip,trip.notes);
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
    if(!entry){
      confirmRosterPhone([trip],phone,{
        onSaved:()=>{
          closeModal();
          feedback.textContent='Number saved for this run and future manifests on this device.';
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
    try{
      const next=load(), {entry,candidates,conflict}=match(trip,next);
      const fullName=trip.riderName||trip.who;
      if(!entry&&(conflict||candidates.length||trip.skipRosterMatch||!fullNameKey(fullName)||
          (trip.riderReference&&match({riderName:fullName},next).candidates.length)))return false;
      const text=notes.trim();
      if(!text&&!entry)return false;
      if(entry&&!trip.notes&&notes===resolve(trip).notes)return true;
      const saved=entry??newContact(trip,fullName);
      const previous=(saved.notes??'').trim();
      const runNote=(trip.notes??'').trim();
      // An imported run may have its own note in addition to the customer's saved notes.
      let memo=text;
      if(runNote&&previous&&previous!==runNote){
        const paragraphs='\n\n'+previous+'\n\n', former='\n\n'+runNote+'\n\n';
        if(paragraphs.includes(former))memo=paragraphs.replace(former,()=>text?'\n\n'+text+'\n\n':'\n\n').trim();
        else if(!text||paragraphs.includes('\n\n'+text+'\n\n'))memo=previous;
        else memo=previous+'\n\n'+text;
      }
      if(memo.length>2000){
        toast('The customer notes are full. Use Save for Future Rides to review and shorten them.');
        return true;
      }
      next.set(saved.reference,{...saved,notes:memo});
      write(next);
      if(trip.notes||!entry){
        change('Update run note for '+trip.id,()=>{
          if(!entry)trip.riderReference=saved.reference;
          trip.notes=notes;
          delete trip.noteAwaitingCustomer;
        });
      }else render();
      toast('Notes saved for this customer’s future rides.');
    }catch(error){toast('Note unchanged. '+error.message);}
    return true;
  }

  function editFutureNotes(trip,draft){
    const {entry}=match(trip);
    if(!entry){
      toast('Use Link Saved Customer to confirm the rider before saving notes for future rides.');
      return;
    }
    const previous=entry.notes??'';
    const resolved=resolve(trip).notes;
    const inherited=!trip.notes?.trim()&&draft===resolved;
    const keepDraft=draft!==(trip.notes?.trim()?trip.notes:resolved);
    const reusable=draft.trim();
    const alreadySaved=('\n\n'+previous.trim()+'\n\n').includes('\n\n'+reusable+'\n\n');
    const proposed=[previous.trim(),inherited||alreadySaved?'':reusable].filter(Boolean).join('\n\n');
    modal('Notes for future rides',
      '<p>Review the notes to keep for '+esc(label(entry))+'. These appear on future rides for this customer.</p>'+
      '<div class="field"><label for="futureNotesText">Customer notes</label><textarea id="futureNotesText" rows="7" maxlength="2000">'+
      esc(proposed)+'</textarea></div><p id="futureNotesStatus" role="status"></p>',
      '<button class="btn primary" id="confirmFutureNotes" type="button">Save Customer Notes</button>'+
      '<button class="btn" id="closeModal" type="button">Cancel</button>');
    $('closeModal').onclick=closeModal;
    $('confirmFutureNotes').onclick=()=>{
      const field=$('futureNotesText'), notes=field.value.trim();
      if(notes.length>2000){
        $('futureNotesStatus').textContent='Keep the customer notes to 2,000 characters or fewer.';
        return;
      }
      try{
        const next=load(),current=match(trip,next).entry;
        if(current?.reference!==entry.reference||(current.notes??'')!==previous)
          throw Error('The saved customer record changed. Reopen these notes and review them again.');
        if(notes!==previous){
          next.set(current.reference,{...current,notes});
          write(next);
        }
        closeModal();
        render();
        if(keepDraft)$('notes').value=draft;
        toast('Customer notes saved for future rides.');
      }catch(error){$('futureNotesStatus').textContent=error.message;}
    };
  }

  reload();
  if(exportButton)exportButton.onclick=exportRoster;
  if(viewButton)viewButton.onclick=viewMasterRoster;
  for(const [type,title] of phoneTypes){
    const input=$('phoneType'+title);
    if(input)input.oninput=()=>{
      const trip=selected();
      if(!trip)return;
      drafts[typedKey(trip,type)]={value:input.value,at:Date.now()};
      try{saveDrafts();}catch{}
    };
  }
  if($('savePhoneTypes'))$('savePhoneTypes').onclick=()=>{
    const trip=selected();
    if(trip)savePhoneTypes(trip);
  };
  window.addEventListener('storage',event=>{
    if(event.key===key||event.key===null){reload();render();}
  });
  const button=$('dayPhoneCheck');
  if(button)button.onclick=()=>openPhoneCheck();
  const locationReports=trip=>match(trip).entry?.locationReports??[];
  return {resolve,hint,importCoverage,coverageText,prepareForImport,saveVerified,saveNote,editFutureNotes,updateContactControls,promptPhoneCheck,loadSheet,fillRuns,routeIdentity,recallIdentity,savedRoutes,checkpoint,phoneDraft,phoneInput,phoneTypeFields,exportRoster,locationReports};
})();
render();
render();
if(typeof state!=='undefined')contactRoster.promptPhoneCheck();

