(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.ManifestImport=api;})(typeof globalThis==='object'?globalThis:this,function(){
  'use strict';
  const clone=x=>JSON.parse(JSON.stringify(x));
  const normalized=x=>String(x??'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
  // OCR sometimes joins a dispatch badge to the right of a rider's name.
  // Strip only recognized trailing labels, and only when a plausible full
  // name remains. Never remove a name word solely because it looks unusual.
  const badgeText='pending|tomorrow|tomorro|today|en route to (?:pickup|drop[ -]?off)|enroute to (?:pickup|drop[ -]?off)|arrived at (?:pu|pickup|drop[ -]?off)|on board|finished|finish run|completed|canceled (?:in advance|by office|by customer|at door)|cancelled (?:in advance|by office|by customer|at door)|no show|outbound|return|ambulatory|wheelchair';
  const onlyBadges=new RegExp('^(?:[\\s•·|–—-]*(?:'+badgeText+'))+[\\s•·|–—-]*$','i');
  const badgeSuffix=new RegExp('(?:\\s+|[•·|–—]\\s*)(?:'+badgeText+')$','i');
  function cleanRiderName(value){
    const original=String(value??'').replace(/\s+/g,' ').trim();
    if(onlyBadges.test(original))return '';
    let name=original;
    for(;;){
      if(!badgeSuffix.test(name))break;
      const next=name.replace(badgeSuffix,'').replace(/[\s•·|–—]+$/u,'').replace(/\s+-$/,'').trim();
      if(next===name)break;
      const words=next.match(/[\p{L}][\p{L}\p{M}'’.-]*/gu)??[];
      if(words.length<2||next.split(/\s+/).length<2)break;
      name=next;
    }
    return name;
  }
  const person=t=>cleanRiderName(t.riderName||t.who||'');
  const exactNameKey=value=>String(value??'').normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
  function cleanSavedTripName(trip){
    if(!trip||typeof trip!=='object')return trip;
    const oldName=trip.riderName||trip.who||'';
    const newName=cleanRiderName(oldName);
    // An invalid status-only or empty saved name needs manual review; never
    // erase the original record or substitute a different rider identity.
    if(!newName)return trip;
    if(trip.riderName&&newName!==oldName)trip.riderName=newName;
    else if(!trip.riderName&&newName!==oldName)trip.who=newName;
    const who=cleanRiderName(trip.who);
    if(trip.who&&who!==trip.who)trip.who=who||newName.split(/\s+/)[0];
    // Keep the already-verified attached contact bound to the same rider;
    // a different snapshot identity is left alone for existing conflict checks.
    if(newName!==oldName&&trip.customerDetails?.riderName===exactNameKey(oldName)){
      trip.customerDetails.riderName=exactNameKey(newName);
      const attachedName=cleanRiderName(trip.customerDetails.name);
      if(attachedName&&exactNameKey(attachedName)===exactNameKey(newName))trip.customerDetails.name=attachedName;
    }
    return trip;
  }
  const samePerson=(a,b)=>{
    if(a.riderReference&&b.riderReference)return a.riderReference===b.riderReference;
    const x=person(a).trim(),y=person(b).trim();
    return !!x&&!!y&&(normalized(x)===normalized(y)||(!x.includes(' ')||!y.includes(' '))&&normalized(x.split(/\s+/)[0])===normalized(y.split(/\s+/)[0]));
  };
  const sameRoute=(a,b)=>normalized(a.pickupArea)===normalized(b.pickupArea)&&normalized(a.dropArea)===normalized(b.dropArea);
  const locked=t=>t.status>0||!!t.outcome||Object.keys(t.actual||{}).length>0;
  function time(text){
    const m=String(text??'').trim().match(/^(\d{1,2})\s*[:.]\s*([0-5]\d)\s*([AP])\s*\.?M\.?$/i);
    if(!m||+m[1]<1||+m[1]>12)return null;
    return (+m[1]%12+(m[3].toUpperCase()==='P'?12:0))*60+ +m[2];
  }
  const clean=s=>s.replace(/\b(?:Tomorrow|Today)\b/gi,'').replace(/\s+/g,' ').trim();
  const streetLine=/^\d[\w-]*\s+[^,]+,\s*[^,]+,?\s+[A-Z]{2}\s+\d{5}(?:-\d{4})?\s*$/i;
  function recoverStops(lines){
    const pickupArea=streetLine.test(lines[0]??'')?lines[0]:'';
    const last=lines.at(-1);
    const divider=lines.length===3?lines[1]:'';
    const dropClock=divider.match(/^(?:[a-z0-9]{1,3}\s*[:;]?\s*)?(\d{1,2}\s*[:.]\s*[0-5]\d\s*[AP]\s*\.?M\.?)$/i);
    const hasTwoStops=pickupArea&&streetLine.test(last??'')&&
      (lines.length===2||lines.length===3&&(dropClock||/^[a-z0-9]{1,3}\s*[:;]\s*[\do]{1,2}\s*[:.]/i.test(divider)));
    return {pickupArea,dropArea:hasTwoStops?last:'',scheduledDrop:dropClock&&hasTwoStops?time(dropClock[1]):null};
  }
  function parse(text){
    const lines=String(text).replace(/\r/g,'').split('\n').map(clean).filter(Boolean), pick=[];
    const label=/\b(?:PU|PICK\s*UP)\s*[:;]?\s*(\d{1,2}\s*[:.]\s*\d{2}\s*[AP]\s*\.?M\.?)/i;
    const dropLabel=/\b(?:DO|D0|DROP\s*OFF)\s*[:;]?\s*(\d{1,2}\s*[:.]\s*\d{2}\s*[AP]\s*\.?M\.?)/i;
    function nameLine(line,firstCard=false){
      // The clipped first card can be preceded by an OCR fragment of the app's
      // vehicle banner (e.g. just “No”). Treat it as a missing rider, not a name.
      // A lone unmatched row still requires explicit name review before saving.
      if(firstCard&&/^no[.\s]*$/i.test(line.replace(/^[^a-z]+/i,'')))return false;
      return /[a-z]/i.test(line)&&!/[\d,:]/.test(line)&&!label.test(line)&&!dropLabel.test(line)&&!!cleanRiderName(line)&&
      !/^(?:assigned|(?:[oq]\s+)?search|no (?:trips|vehicle(?: assigned)?)|routingbox|anthony$|pending$|outbound$|return$|back\b|chrome\b)/i.test(line.replace(/^[^a-z]+/i,''));}
    for(let i=0;i<lines.length;i++)if(label.test(lines[i])){
      // A clipped card has no rider line. Do not borrow a header or a name from another card.
      const name=i-1;
      pick.push({index:i,nameIndex:name>=0&&nameLine(lines[name],pick.length===0)?name:i,name:name>=0&&nameLine(lines[name],pick.length===0)?cleanRiderName(lines[name]):'',match:lines[i].match(label)});
    }
    const rows=[],warnings=[];
    for(let n=0;n<pick.length;n++){
      const p=pick[n],end=pick[n+1]?.nameIndex??lines.length;
      let di=-1;for(let k=p.index+1;k<end;k++)if(dropLabel.test(lines[k])){di=k;break;}
      const address=a=>{
        const useful=a.filter(l=>!/^(?:assigned|no (?:trips|vehicle)|pending|search|back\b)/i.test(l)&&/[a-z0-9]/i.test(l));
        // Bottom-of-screen icons can OCR as one or two letters. Never treat those
        // as a complete address, or append icon noise after a complete ZIP.
        while(useful.length&&/^[^a-z0-9]*[a-z]{1,3}[^a-z0-9]*$/i.test(useful.at(-1))&&
          (useful.length===1||/\b\d{5}(?:-\d{4})?$/.test(useful.at(-2))))useful.pop();
        return useful.join(' ').trim();
      };
      const stops=di<0?recoverStops(lines.slice(p.index+1,end)):{
        scheduledDrop:time(lines[di].match(dropLabel)[1]),
        pickupArea:address(lines.slice(p.index+1,di)),
        dropArea:address(lines.slice(di+1,end)),
      };
      const first=p.name.split(/\s+/)[0]||'';
      const row={riderName:p.name,who:first===first.toUpperCase()?first.slice(0,1)+first.slice(1).toLowerCase():first,
        scheduled:time(p.match[1]),...stops,kind:null};
      const previous=rows.find(r=>samePerson(r,row)&&normalized(r.pickupArea)===normalized(row.dropArea)&&normalized(r.dropArea)===normalized(row.pickupArea));
      if(previous)row.kind='Return';
      rows.push(row);
      if(di<0){
        row._recoveredStops=Boolean(stops.dropArea);
        if(!stops.dropArea)warnings.push('Run '+rows.length+': verify the missing drop-off address.');
      }
    }
    if(!rows.length)warnings.push('No complete pickup labels were found. Check the recognized text or enter the run below.');
    return {rows,warnings};
  }
  function validate(row){
    const errors=[];
    if(row.pickupNotice!==undefined&&!['auto','none','dialysis','counseling','treatment','program','session'].includes(row.pickupNotice))errors.push('pickup reminder');
    if(row.dialysisReturn!==undefined&&typeof row.dialysisReturn!=='boolean')errors.push('dialysis return flag');
    if(!person(row).trim()||person(row).length>100)errors.push('rider name');
    if(!Number.isInteger(row.scheduled)||row.scheduled<0||row.scheduled>=1440)errors.push('pickup time');
    if(row.scheduledDrop!==null&&row.scheduledDrop!==undefined&&(!Number.isInteger(row.scheduledDrop)||row.scheduledDrop<0||row.scheduledDrop>=1440))errors.push('drop-off time');
    if(row.driveMiles!=null&&(!Number.isFinite(row.driveMiles)||row.driveMiles<0||row.driveMiles>=720))errors.push('loaded mileage');
    for(const k of ['pickupArea','dropArea'])if(typeof row[k]!=='string'||row[k].trim().length<5||row[k].length>350)errors.push(k==='pickupArea'?'pickup address':'drop-off address');
    return errors;
  }
  function match(row,trips){
    const exact=trips.filter(t=>samePerson(t,row)&&sameRoute(t,row)&&t.scheduled===row.scheduled);
    if(exact.length===1)return {id:exact[0].id,locked:locked(exact[0]),reason:'Same rider, time and route'};
    const route=trips.filter(t=>samePerson(t,row)&&sameRoute(t,row));
    if(route.length===1)return {id:route[0].id,locked:locked(route[0]),reason:'Same rider and route · review schedule change'};
    const atTime=trips.filter(t=>samePerson(t,row)&&t.scheduled===row.scheduled);
    if(atTime.length===1)return {id:atTime[0].id,locked:locked(atTime[0]),reason:'Same rider and time · review address change'};
    if(exact.length||route.length||atTime.length)return {ambiguous:true,reason:'Several possible matches · choose the existing run'};
    // A changed route AND time cannot safely be matched by first name alone.
    if(trips.some(t=>samePerson(t,row)))return {ambiguous:true,reason:'Rider already appears today · choose existing run or add a new leg'};
    return {reason:'New run'};
  }
  function oneCharacterApart(a,b){
    if(a.length>b.length)return oneCharacterApart(b,a);
    if(b.length-a.length>1)return false;
    let index=0;
    while(index<a.length&&a[index]===b[index])index++;
    if(a.length===b.length)return a.slice(index+1)===b.slice(index+1);
    return a.slice(index)===b.slice(index+1);
  }
  function possibleDuplicate(a,b,{ocrOverlap=false}={}){
    if(a.riderReference&&b.riderReference&&a.riderReference!==b.riderReference)return false;
    const name=normalized(person(a)),other=normalized(person(b));
    if(!name||!other||!Number.isInteger(a.scheduled)||!Number.isInteger(b.scheduled))return false;
    const sameTime=a.scheduled===b.scheduled;
    if(name===other&&sameTime)return true;
    if(!ocrOverlap||!normalized(a.pickupArea)||!normalized(a.dropArea)||!sameRoute(a,b))return false;
    const sameDrop=Number.isInteger(a.scheduledDrop)&&a.scheduledDrop===b.scheduledDrop;
    if(sameTime&&sameDrop&&name.length>=5&&oneCharacterApart(name,other))return true;
    return name===other&&sameDrop&&Math.abs(a.scheduled-b.scheduled)===1;
  }
  function reversedRoute(a,b){
    return !!normalized(a.pickupArea)&&!!normalized(a.dropArea)&&
      normalized(a.pickupArea)===normalized(b.dropArea)&&normalized(a.dropArea)===normalized(b.pickupArea);
  }
  function isReturn(a,b){return samePerson(a,b)&&reversedRoute(a,b);}
  function suggestReturnRider(rows,index){
    const trip=rows[index];
    if(!trip||person(trip).trim()||!Number.isInteger(trip.scheduled)||normalized(trip.pickupArea)===normalized(trip.dropArea))return null;
    const matches=rows.flatMap((candidate,otherIndex)=>(
      person(candidate).trim()&&Number.isInteger(candidate.scheduled)&&candidate.scheduled>trip.scheduled&&reversedRoute(trip,candidate)
        ?[{index:otherIndex,name:person(candidate),scheduled:candidate.scheduled}]:[]));
    return matches.length===1?matches[0]:null;
  }
  function deduplicate(rows){
    const found=new Set();
    return rows.filter(row=>{const key=[normalized(person(row)),row.scheduled,normalized(row.pickupArea),normalized(row.dropArea)].join('|');if(found.has(key))return false;found.add(key);return true;});
  }
  const formatTime=minutes=>String(Math.floor(minutes/60)).padStart(2,'0')+':'+String(minutes%60).padStart(2,'0');
  function combineScreenshotRows(rows){
    const combined=[];
    // RoutingBox's ordinal street names can produce "Sth" for "5th" in OCR.
    const addressKey=value=>normalized(String(value??'').replace(/\bsth\b/gi,'5th'));
    for(const row of rows){
      const matches=combined.filter(saved=>{
        if(saved.scheduled!==row.scheduled||!Number.isInteger(row.scheduled))return false;
        const samePage=saved._screenshot===row._screenshot;
        const bothDropTimes=Number.isInteger(row.scheduledDrop)&&Number.isInteger(saved.scheduledDrop);
        const sameDropTime=bothDropTimes&&row.scheduledDrop===saved.scheduledDrop;
        const pickup=addressKey(row.pickupArea),drop=addressKey(row.dropArea),savedDrop=addressKey(saved.dropArea);
        const savedPickup=addressKey(saved.pickupArea);
        const samePickup=Boolean(pickup&&pickup===savedPickup);
        const sameDrop=Boolean(drop&&drop===savedDrop);
        const name=normalized(person(row)),savedName=normalized(person(saved));
        if(samePickup&&sameDrop){
          if(name&&name===savedName)return true;
          if(samePage||!sameDropTime)return false;
          return !name||!savedName||
            (Math.min(name.length,savedName.length)>=5&&oneCharacterApart(name,savedName));
        }
        if(samePage||!sameDropTime||!name||name!==savedName)return false;
        const near=(x,y)=>Math.min(x.length,y.length)>=10&&oneCharacterApart(x,y);
        return (samePickup&&(!drop||!savedDrop||near(drop,savedDrop)))||
          (sameDrop&&(!pickup||!savedPickup||near(pickup,savedPickup)));
      });
      if(matches.length!==1){combined.push({...row});continue;}
      const saved=matches[0];
      if(!person(saved)&&person(row)){saved.riderName=row.riderName;saved.who=row.who;}
      if(!Number.isInteger(saved.scheduledDrop)&&Number.isInteger(row.scheduledDrop))saved.scheduledDrop=row.scheduledDrop;
      else if(Number.isInteger(saved.scheduledDrop)&&Number.isInteger(row.scheduledDrop)&&saved.scheduledDrop!==row.scheduledDrop)
        (saved._ocrConflicts??={})['drop-off time']=formatTime(row.scheduledDrop);
      if(!saved.kind&&row.kind)saved.kind=row.kind;
      for(const [key,label] of [['pickupArea','pickup address'],['dropArea','drop-off address']]){
        if(!saved[key])saved[key]=row[key];
        else if(row[key]&&addressKey(saved[key])!==addressKey(row[key])){
          (saved._ocrConflicts??={})[label]=row[key];
        }
      }
      if(person(saved)&&person(row)&&normalized(person(saved))!==normalized(person(row))){
        (saved._ocrConflicts??={})['rider name']=person(row);
      }
      if(/\bsth\b/i.test(saved.pickupArea)&&!/\bsth\b/i.test(row.pickupArea))saved.pickupArea=row.pickupArea;
    }
    return combined.sort((a,b)=>(a.scheduled??Infinity)-(b.scheduled??Infinity));
  }
  function validHistoryDate(value){
    if(!/^\d{4}-\d{2}-\d{2}$/.test(value??''))return false;
    const date=new Date(value+'T00:00:00Z');
    return Number.isFinite(+date)&&date.toISOString().slice(0,10)===value;
  }
  const exactText=value=>String(value??'').normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ');
  function fullHistoryName(trip){
    const name=exactText(person(trip));
    const words=name.split(' ');
    return words.length>1&&[words[0],words.at(-1)].every(word=>(word.match(/\p{L}/gu)?.length??0)>=2)?name:'';
  }
  const savedTime=value=>Number.isInteger(value)&&value>=0&&value<1440;
  function savedCustomerRoute(value){
    const {serviceDate,scheduled,scheduledDrop,pickupArea,dropArea,kind,evidence,notes=''}=value??{};
    const validAddress=address=>typeof address==='string'&&address.trim().length>=5&&address.length<=350;
    if(!validHistoryDate(serviceDate)||!savedTime(scheduled)||!savedTime(scheduledDrop)||
      !validAddress(pickupArea)||!validAddress(dropArea)||
      !['Outbound','Return'].includes(kind)||!['completed','manifest'].includes(evidence)||
      typeof notes!=='string'||notes.length>2000)return null;
    return {serviceDate,scheduled,scheduledDrop,pickupArea:pickupArea.trim(),dropArea:dropArea.trim(),kind,evidence,notes};
  }
  function completedRoutes(day){
    if(day?.clockMode!=='device'||!validHistoryDate(day.serviceDate)||!Array.isArray(day.trips))return [];
    return day.trips.slice(0,100).filter(t=>t?.outcome==='Completed'&&t.status===6&&Number.isFinite(t.actual?.Finished)&&
      savedTime(t.scheduled)&&savedTime(t.scheduledDrop)&&validate(t).length===0&&
      (t.riderReference||fullHistoryName(t))).map(t=>({
      serviceDate:day.serviceDate,riderName:person(t),riderReference:t.riderReference??'',
      scheduled:t.scheduled,scheduledDrop:t.scheduledDrop,pickupArea:t.pickupArea,dropArea:t.dropArea,kind:t.kind,
    }));
  }
  function historicalDrop(row,serviceDate,routes){
    if(exactText(row.dropArea)||!validHistoryDate(serviceDate)||!savedTime(row.scheduled)||!savedTime(row.scheduledDrop))return null;
    const name=fullHistoryName(row),pickup=exactText(row.pickupArea);
    if(!pickup||(!name&&!row.riderReference))return null;
    const matches=routes.filter(trip=>{
      if(!validHistoryDate(trip.serviceDate)||trip.serviceDate>=serviceDate||
        trip.scheduled!==row.scheduled||trip.scheduledDrop!==row.scheduledDrop||exactText(trip.pickupArea)!==pickup||
        !exactText(trip.dropArea))return false;
      return row.riderReference&&trip.riderReference?row.riderReference===trip.riderReference:
        !!name&&name===fullHistoryName(trip);
    });
    if(new Set(matches.map(t=>exactText(t.dropArea))).size>1||
      new Set(matches.map(t=>t.riderReference).filter(Boolean)).size>1)return {conflict:true};
    const latest=matches.sort((a,b)=>Number(a.evidence==='manifest')-Number(b.evidence==='manifest')||
      b.serviceDate.localeCompare(a.serviceDate))[0];
    return latest?{dropArea:latest.dropArea,serviceDate:latest.serviceDate,kind:latest.kind,
      ...(latest.evidence==='manifest'?{evidence:'manifest'}:{})}:null;
  }
  function newTrip(row,id){const first=cleanRiderName(row.who)||person(row).split(/\s+/)[0];return {id,who:/^[A-Z][A-Z']+$/.test(first)?first.slice(0,1)+first.slice(1).toLowerCase():first,riderName:person(row),scheduled:row.scheduled,scheduledDrop:row.scheduledDrop??null,
    pickupArea:row.pickupArea.trim(),dropArea:row.dropArea.trim(),kind:row.kind==='Return'?'Return':'Outbound',pickupNotice:row.pickupNotice||(row.dialysisReturn===true?'dialysis':'auto'),dialysisReturn:row.dialysisReturn===true,
    ...(row.riderReference?{riderReference:row.riderReference}:{}),
    ...(row.manifestPhone?{manifestPhone:row.manifestPhone}:{}),
    status:0,actual:{},outcome:null,notes:row.notes||'',phone:'',fare:null,drive:null,driveMiles:row.driveMiles??null,driveMilesEstimated:!!row.driveMilesEstimated,reposition:null,repositionMiles:null,combinedApproach:null};}
  function merge(day,entries,now){
    const out=clone(day),before=clone(day.trips),used=new Set(),scheduleChanged=new Set(),changes={added:[],updated:[],preserved:[]};
    const removed=Array.isArray(out.cancellationArchive)?out.cancellationArchive:[];
    let seq=Math.max(out.tripSeq||0,...[...out.trips,...removed].map(t=>+(String(t.id).match(/(\d+)$/)?.[1]||0)));
    const id=()=>{let value;do{value='F-'+String(++seq).padStart(3,'0');}while(out.trips.some(t=>t.id===value));return value;};
    for(const {row,target} of entries){
      if(target==='skip')continue;
      const errors=validate(row);if(errors.length)throw Error('Check '+errors.join(', '));
      if(!target)throw Error('Choose a match or Add new run for every included row.');
      const canceled=removed.find(t=>samePerson(t,row)&&sameRoute(t,row)&&t.scheduled===row.scheduled);
      if(canceled){changes.preserved.push(canceled.id);continue;}
      if(target==='new'){
        const duplicate=out.trips.find(t=>samePerson(t,row)&&sameRoute(t,row)&&t.scheduled===row.scheduled);
        if(duplicate){changes.preserved.push(duplicate.id);continue;}
        const t=newTrip(row,id());out.trips.push(t);changes.added.push(t.id);continue;
      }
      if(used.has(target))throw Error('Two screenshot rows are assigned to '+target+'. Choose the correct match.');used.add(target);
      const t=out.trips.find(t=>t.id===target);if(!t)throw Error('The selected run no longer exists. Review again.');
      if(t.riderReference&&row.riderReference&&t.riderReference!==row.riderReference){
        throw Error('Rider references differ for '+t.id+'. Choose the correct run or add a separate assignment.');
      }
      if(locked(t)){changes.preserved.push(t.id);continue;}
      const oldRoute=[t.pickupArea,t.dropArea].join('|');
      const patch={pickupNotice:row.pickupNotice??t.pickupNotice??(t.dialysisReturn===true?'dialysis':'auto'),dialysisReturn:row.dialysisReturn===undefined?t.dialysisReturn===true:row.dialysisReturn,scheduled:row.scheduled,scheduledDrop:row.scheduledDrop??t.scheduledDrop??null,pickupArea:row.pickupArea.trim(),dropArea:row.dropArea.trim(),kind:row.kind||t.kind||'Outbound'};
      if(row.notes&&!t.notes&&samePerson(t,row))patch.notes=row.notes;
      if(row.manifestPhone&&samePerson(t,row)&&
        (t.riderReference||'')===(row.riderReference||''))t.manifestPhone=row.manifestPhone;
      if(Object.keys(patch).some(k=>t[k]!==patch[k])){
        t.manifestRevisions??=[];t.manifestRevisions.push({at:now,before:{scheduled:t.scheduled,scheduledDrop:t.scheduledDrop??null,pickupArea:t.pickupArea,dropArea:t.dropArea,kind:t.kind},after:clone(patch)});
        if(t.scheduled!==patch.scheduled||(t.scheduledDrop??null)!==patch.scheduledDrop||oldRoute!==[patch.pickupArea,patch.dropArea].join('|')||t.kind!==patch.kind){scheduleChanged.add(t.id);delete t.agreedPickup;}
        Object.assign(t,patch);
        if(oldRoute!==[t.pickupArea,t.dropArea].join('|')){t.drive=null;t.driveMiles=null;t.driveMilesEstimated=false;delete t.pickupTown;delete t.dropTown;}
        changes.updated.push(t.id);
      }else changes.preserved.push(t.id);
    }
    if(out.trips.length>100)throw Error('A day can contain at most 100 runs.');
    // Leave saved history/current interactions in place; insert new work into
    // the remaining schedule without moving it in front of an active run.
    let lastProtected=-1;out.trips.forEach((t,i)=>{if(locked(t))lastProtected=i;});
    const prefix=out.trips.slice(0,lastProtected+1),remaining=out.trips.slice(lastProtected+1).sort((a,b)=>a.scheduled-b.scheduled);
    out.trips=[...prefix,...remaining];out.tripSeq=seq;
    const pending=out.trips.filter(t=>!locked(t));
    const originMap=trips=>{let prev=null;const map=new Map();for(const t of trips){if(t.outcome==='Canceled in Advance'||(t.outcome==='Canceled by Customer'&&!Number.isFinite(t.actual?.['Arrived at Pickup'])))continue;map.set(t.id,prev);prev=t.id;}return map;};
    const oldOrigins=originMap(before),newOrigins=originMap(out.trips);
    for(const t of pending)if(oldOrigins.get(t.id)!==newOrigins.get(t.id)||scheduleChanged.has(t.id)){
      t.reposition=null;t.repositionMiles=null;t.combinedApproach=null;
    }
    out.manifestUpdatedAt=now;
    return {day:out,changes};
  }
  function canReplaceUnstarted(day,today){
    return validHistoryDate(day?.serviceDate)&&validHistoryDate(today)&&day.serviceDate>today&&
      day.shift?.start==null&&day.shift?.end==null&&Array.isArray(day.trips)&&day.trips.length>0&&
      day.trips.every(t=>!locked(t));
  }
  // A previously imported clipped header may exist in a future-day manifest.
  // Only propose an exact, unambiguous pair, never alter saved trips automatically.
  function clippedHeaderDuplicates(day,today){
    if(!canReplaceUnstarted(day,today))return [];
    return day.trips.flatMap(trip=>{
      if(normalized(person(trip))!=='no'||trip.riderReference||trip.phone||trip.manifestPhone||
        String(trip.notes||'').trim()||trip.fare!=null||trip.pickupNotice&&trip.pickupNotice!=='auto'||
        !Number.isInteger(trip.scheduledDrop)||validate(trip).some(error=>error!=='rider name'))return [];
      const matches=day.trips.filter(candidate=>candidate!==trip&&fullHistoryName(candidate)&&
        candidate.scheduled===trip.scheduled&&candidate.scheduledDrop===trip.scheduledDrop&&sameRoute(candidate,trip));
      return matches.length===1?[{id:trip.id,matchId:matches[0].id}]:[];
    });
  }
  function replaceUnstarted(day,entries,now,today){
    if(!canReplaceUnstarted(day,today))throw Error('Only a future manifest with no recorded progress can be replaced.');
    const included=entries.filter(e=>e.target!=='skip');
    if(!included.length)throw Error('Include at least one run.');
    const base=clone(day),keep=[],used=new Set();
    const chosen=included.map(({row})=>{
      const name=normalized(person(row));
      const candidates=base.trips.filter(t=>!used.has(t.id)&&normalized(person(t))===name&&
        t.scheduled===row.scheduled&&sameRoute(t,row)&&(!t.riderReference||!row.riderReference||t.riderReference===row.riderReference));
      // Preserve unambiguous saved run-specific data. Identical duplicate rows
      // with conflicting contact links must be reviewed against the roster.
      const refs=new Set(candidates.map(t=>t.riderReference).filter(Boolean));
      const phones=new Set(candidates.map(t=>t.phone).filter(Boolean));
      const notes=new Set(candidates.map(t=>t.notes).filter(Boolean));
      const best=refs.size<=1&&phones.size<=1&&notes.size<=1?candidates.sort((a,b)=>
        Number(!!b.phone)+Number(!!b.notes)+Number(!!b.riderReference)-Number(!!a.phone)-Number(!!a.notes)-Number(!!a.riderReference))[0]:null;
      if(best){used.add(best.id);keep.push(best);return {row,target:best.id};}
      return {row,target:'new'};
    });
    base.trips=keep;
    const result=merge(base,chosen,now);
    result.day.trips.sort((a,b)=>a.scheduled-b.scheduled);
    if(!result.day.trips.some(t=>t.id===result.day.selected))result.day.selected=result.day.trips[0]?.id??null;
    result.removed=day.trips.length-keep.length;
    return result;
  }
  return {cleanRiderName,cleanSavedTripName,parse,time,validate,match,deduplicate,combineScreenshotRows,possibleDuplicate,isReturn,suggestReturnRider,completedRoutes,historicalDrop,savedCustomerRoute,merge,newTrip,locked,canReplaceUnstarted,clippedHeaderDuplicates,replaceUnstarted};
});

