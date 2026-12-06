'use strict';

contactRoster=(()=>{
  const key=STORE+'_contact_roster_v1';
  const status=$('contactRosterStatus');
  const picker=$('contactRosterFile');
  const label=contact=>contact.firstName+(contact.lastInitial?' '+contact.lastInitial+'.':'');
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
    const fields=['rider reference','first name','last initial','phone number','verified on'];
    const indices=fields.map(name=>columns.indexOf(name));
    if(indices.includes(-1)||fields.some(name=>columns.indexOf(name)!==columns.lastIndexOf(name))){
      throw Error('Use the contact roster template with the five named columns.');
    }
    if(!rows.length||rows.length>2000)throw Error('Use a roster with 1 to 2,000 contact rows.');
    const result=new Map();
    rows.forEach((row,i)=>{
      const [reference,firstName,rawInitial,rawPhone,verifiedOn]=indices.map(index=>row[index]??'');
      const lastInitial=rawInitial.replace(/\.$/,'').toUpperCase();
      const phone=messagePhone(rawPhone);
      const date=new Date(verifiedOn+'T00:00:00Z');
      const validDate=/^\d{4}-\d{2}-\d{2}$/.test(verifiedOn)&&
        Number.isFinite(+date)&&date.toISOString().slice(0,10)===verifiedOn&&verifiedOn<=localServiceDate();
      if(!validRiderReference(reference)||!firstName||firstName.length>80||
        (lastInitial&&!/^\p{L}$/u.test(lastInitial))||(rawPhone&&!phone)||(verifiedOn&&(!phone||!validDate))){
        throw Error('Check the rider reference, name, phone and verification date in contact row '+(i+1)+'.');
      }
      if(result.has(reference))throw Error('Duplicate rider reference in contact row '+(i+1)+'.');
      result.set(reference,{reference,firstName,lastInitial,phone,verifiedOn});
    });
    return result;
  }

  function repeatKey(trip){
    const clean=value=>String(value??'').normalize('NFKC').toLowerCase().trim().replace(/\s+/g,' ');
    const name=clean(trip.riderName||trip.who);
    const parts=name.split(' ');
    const stops=[clean(trip.pickupArea),clean(trip.dropArea)];
    if(parts.length<2||[parts[0],parts.at(-1)].some(part=>(part.match(/\p{L}/gu)?.length??0)<2)||
      stops.some(stop=>stop.length<5)||stops[0]===stops[1])return null;
    return JSON.stringify([name,...stops.sort()]);
  }

  function repeatMatch(trip){
    const route=repeatKey(trip);
    if(!route)return null;
    const matches=[...contacts.values()].filter(entry=>Array.isArray(entry.confirmedRoutes)&&entry.confirmedRoutes.includes(route));
    if(matches.length!==1)return null;
    const entry=matches[0];
    return {reference:entry.reference,name:label(entry)};
  }

  function updateRepeatLink(reference,route,remember){
    if(!reference||!route)return;
    const next=load(),entry=next.get(reference);
    if(!entry)throw Error('The roster changed. Open the rider link again.');
    const routes=Array.isArray(entry.confirmedRoutes)?entry.confirmedRoutes:[];
    if(routes.includes(route)===remember)return;
    const confirmedRoutes=remember?[...routes,route]:routes.filter(item=>item!==route);
    next.set(reference,{...entry,confirmedRoutes});
    write(next);
  }

  function resolve(trip){
    const entry=contacts.get(trip?.riderReference);
    const saved=messagePhone(trip?.phone);
    const name=entry?label(entry):'';
    const verified=!!(entry?.verifiedOn||saved);
    const phone=(entry?.verifiedOn?entry.phone:saved)??entry?.phone??null;
    const manifest=messagePhone(trip?.manifestPhone);
    const mismatch=!!(verified&&manifest&&manifest!==phone);
    const details=[];
    if(name)details.push(name);
    if(entry?.verifiedOn)details.push('Roster number verified '+entry.verifiedOn+'.');
    else if(saved)details.push('Number verified for this run.');
    else if(phone)details.push('Roster number unverified.');
    else details.push('No verified number saved.');
    if(trip?.riderReference&&!entry)details.push('Rider reference is absent from this roster.');
    if(mismatch)details.push('Manifest number differs. The verified number is shown.');
    return {name,phone,verified,label:details.join(' · ')};
  }

  picker.onchange=async event=>{
    const file=event.target.files[0];
    const current=++readSequence;
    event.target.value='';
    if(!file)return;
    try{
      if(file.size>1024*1024)throw Error('Choose a CSV smaller than 1 MB.');
      const contents=await file.text();
      if(current!==readSequence)return;
      const incoming=parse(contents);
      const next=load();
      let kept=0;
      for(const [reference,record] of incoming){
        const previous=next.get(reference);
        if(previous?.verifiedOn&&(
          !record.verifiedOn||record.verifiedOn<previous.verifiedOn||
          (record.verifiedOn===previous.verifiedOn&&record.phone!==previous.phone)
        )){
          kept++;
          continue;
        }
        const sameName=previous?.firstName.toLowerCase()===record.firstName.toLowerCase()&&
          previous.lastInitial===record.lastInitial;
        next.set(reference,sameName?{...previous,...record}:record);
      }
      write(next);
      render();
      status.textContent=incoming.size+' contacts read. '+kept+' saved verified numbers kept. '+next.size+' total on this device.';
    }catch(error){
      if(current===readSequence)status.textContent='Roster unchanged. '+(error.message||'Could not save the file in this browser.');
    }
  };

  $('linkRider').onclick=()=>{
    const trip=selected();
    if(!trip)return;
    if(!contacts.size){toast('Import a Contact Roster CSV in Settings first.');return;}
    const route=repeatKey(trip);
    const options=[...contacts.values()].map(entry=>'<option value="'+esc(entry.reference)+'">'+
      esc(label(entry)+' · '+entry.reference)+'</option>').join('');
    modal('Link a roster contact',
      '<p>Confirm the rider reference for '+esc(trip.riderName||trip.who)+' on '+esc(trip.id)+'.</p>'+
      (route?'<p class="small muted">'+esc(trip.pickupArea)+' → '+esc(trip.dropArea)+'</p>':'')+
      '<div class="field"><label for="contactReference">Roster contact</label><select id="contactReference">'+
      '<option value="">No roster link</option>'+options+'</select></div>'+
      (route?'<label><input type="checkbox" id="rememberRiderRoute" checked> Remember this name and both stops for future manifests</label>':'')+
      '<p id="linkRiderError" role="alert"></p>',
      '<button class="btn primary" id="saveContactReference">Save Rider Link</button><button class="btn" id="closeModal">Cancel</button>');
    $('contactReference').value=contacts.has(trip.riderReference)?trip.riderReference:'';
    if(route&&contacts.has(trip.riderReference)){
      const checkbox=$('rememberRiderRoute');
      checkbox.checked=!!contacts.get(trip.riderReference).confirmedRoutes?.includes(route);
    }
    $('closeModal').onclick=closeModal;
    $('saveContactReference').onclick=()=>{
      const reference=$('contactReference').value;
      if(!state.trips.includes(trip)||trip!==selected()||(reference&&!contacts.has(reference))){
        closeModal();
        toast('The trip or roster changed. Open the rider link again.');
        return;
      }
      try{
        const saved=contacts.has(trip.riderReference)?trip.riderReference:'';
        updateRepeatLink(reference||saved,route,!!reference&&!!$('rememberRiderRoute')?.checked);
      }catch(error){
        $('linkRiderError').textContent=error.message;
        return;
      }
      closeModal();
      if(reference===(trip.riderReference??''))return;
      change('Update roster link for '+trip.id,()=>{
        if(reference)trip.riderReference=reference;
        else delete trip.riderReference;
      });
    };
  };

  function saveVerified(trip,phone){
    if(!contacts.has(trip.riderReference))return false;
    const feedback=$('copyPhoneFeedback');
    if(!phone){feedback.textContent='Enter a number to verify for this roster contact.';return true;}
    try{
      const next=load(),entry=next.get(trip.riderReference);
      if(!entry)throw Error('The roster changed. Link this rider again.');
      next.set(entry.reference,{...entry,phone,verifiedOn:localServiceDate()});
      write(next);
      render();
      feedback.textContent='Verified number saved to the roster on this device.';
    }catch(error){
      feedback.textContent='Number unchanged. '+error.message;
    }
    return true;
  }

  reload();
  window.addEventListener('storage',event=>{
    if(event.key===key||event.key===null){reload();render();}
  });
  return {resolve,saveVerified,repeatMatch};
})();
render();
