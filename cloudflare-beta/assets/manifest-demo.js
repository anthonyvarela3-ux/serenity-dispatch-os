(() => {
  'use strict';
  const liveOrigin='https://autumn-hill-2d59.anthonyvarela3.workers.dev';
  const demoOrigin='https://serenity-dispatch-test.trustworthybiscuit.chatgpt.site';
  const channel='serenity-manifest-v1';
  const demo=document.documentElement.dataset.environment==='demo';
  const notice=$('manifestDemoStatus');
  if(!notice||location.origin!==(demo?demoOrigin:liveOrigin))return;

  function report(message){
    notice.hidden=false;
    notice.textContent=message;
  }

  // The demo gets only the fields needed to replay the approved schedule.
  function scheduleRow(trip){
    const who=dispatchFirstName(trip);
    return {
      id:trip.id,who,riderName:who,kind:trip.kind,
      scheduled:trip.scheduled,scheduledDrop:trip.scheduledDrop??null,
      pickupArea:trip.pickupArea,dropArea:trip.dropArea,
      drive:trip.drive,driveMiles:trip.driveMiles,
      driveMilesEstimated:trip.driveMilesEstimated===true,
      reposition:trip.reposition,repositionMiles:trip.repositionMiles,
      repositionMilesEstimated:trip.repositionMilesEstimated===true,
      combinedApproach:trip.combinedApproach,
    };
  }

  if(!demo){
    const connect=$('connectManifestDemo');
    let child=null,token=null,ready=false,pending=null,receiptTimer=null;
    function stopWaiting(){
      clearTimeout(receiptTimer);
      receiptTimer=null;
    }
    function send(){
      stopWaiting();
      if(!pending)return;
      if(!ready||!child||child.closed){
        report('Schedule ready to copy. Open Test Demo to connect.');
        return;
      }
      child.postMessage({channel,kind:'schedule',token,...pending},demoOrigin);
      report('Copying schedule to Test Demo…');
      receiptTimer=setTimeout(()=>{
        ready=false;
        report('Copy not confirmed. Tap Open Test Demo to reconnect.');
      },12000);
    }
    connect.hidden=false;
    connect.onclick=()=>{
      if(child&&!child.closed&&ready){child.focus();send();return;}
      stopWaiting();
      child=window.open(demoOrigin+'/?manifest-link=1','_blank');
      ready=false;
      if(!child){report('Allow this tab to open Test Demo, then try again.');return;}
      token=crypto.randomUUID();
      report('Opening Test Demo. If sign-in is required, finish signing in and reconnect here.');
    };
    window.addEventListener('message',event=>{
      if(!child||event.origin!==demoOrigin||event.source!==child||event.data?.channel!==channel)return;
      const data=event.data;
      if(data.kind==='listening'){
        ready=false;
        child.postMessage({channel,kind:'hello',token},demoOrigin);
        return;
      }
      if(data.token!==token)return;
      if(data.kind==='ready'){
        ready=true;
        if(pending)send();
        else report('Test Demo connected. New uploads will also open there.');
      }else if(data.kind==='copied'&&data.id===pending?.id){
        stopWaiting();
        const count=pending.rows.length;
        pending=null;
        report('Copied '+count+' '+(count===1?'run':'runs')+' to Test Demo.');
      }else if(data.kind==='failed'&&data.id===pending?.id){
        stopWaiting();
        report('Test Demo could not save this schedule. Tap Open Test Demo to retry.');
      }
    });
    manifestDemoBridge=(day,mode)=>{
      pending={id:crypto.randomUUID(),serviceDate:day.serviceDate,mode,rows:day.trips.map(scheduleRow)};
      send();
    };
    return;
  }

  if(!new URLSearchParams(location.search).has('manifest-link'))return;
  const parent=window.opener;
  if(!parent){report('To receive an upload, open Test Demo from Live Driver.');return;}
  let token=null;
  const reply=(kind,details={})=>parent.postMessage({channel,kind,token,...details},liveOrigin);
  reply('listening');
  window.addEventListener('message',event=>{
    if(event.origin!==liveOrigin||event.source!==parent||event.data?.channel!==channel)return;
    const data=event.data;
    if(data.kind==='hello'&&typeof data.token==='string'&&data.token.length===36){
      token=data.token;
      report('Connected to Live Driver. Waiting for an uploaded schedule.');
      reply('ready');
      return;
    }
    if(data.kind!=='schedule'||!token||data.token!==token)return;
    try{
      if(state.liveDemoReceipt!==data.id)applySchedule(data);
      else if(JSON.parse(localStorage.getItem(STORE))?.liveDemoReceipt!==data.id)persist();
      const saved=JSON.parse(localStorage.getItem(STORE));
      if(saved?.liveDemoReceipt!==data.id)throw Error('Schedule not saved');
      report('Received '+data.rows.length+' '+(data.rows.length===1?'run':'runs')+' from Live Driver.');
      reply('copied',{id:data.id});
    }catch{
      report('This schedule could not be saved in Test Demo.');
      reply('failed',{id:data.id});
    }
  });

  function applySchedule({id,serviceDate,mode,rows}){
    if(typeof id!=='string'||id.length!==36||!['new','merge'].includes(mode)||
      !/^\d{4}-\d{2}-\d{2}$/.test(serviceDate)||!Array.isArray(rows)||rows.length<1||rows.length>100)
      throw Error('Invalid schedule');
    const ids=new Set();
    const prior=mode==='merge'&&state.serviceDate===serviceDate&&state.liveDemoReceipt?
      new Map(state.trips.map(trip=>[trip.id,trip])):null;
    const trips=rows.map(raw=>{
      if(!raw||!/^F-\d{3,}$/.test(raw.id)||ids.has(raw.id)||typeof raw.who!=='string')throw Error('Invalid run');
      const row=scheduleRow(raw);
      if(ManifestImport.validate(row).length)throw Error('Invalid run');
      ids.add(row.id);
      const before=prior?.get(row.id);
      if(before?.who===row.who&&ManifestImport.locked(before))return before;
      const trip=ManifestImport.newTrip(row,row.id);
      for(const field of ['drive','driveMiles','reposition','repositionMiles','combinedApproach']){
        if(Number.isFinite(row[field])&&row[field]>=0&&row[field]<1440)trip[field]=row[field];
      }
      trip.repositionMilesEstimated=row.repositionMilesEstimated;
      return trip;
    });
    const fresh=prior?state:{...seed(),settings:deep(state.settings),clockMode:'simulation'};
    const selected=trips.some(trip=>trip.id===fresh.selected)?fresh.selected:trips[0].id;
    const handoff=prior&&ids.has(fresh.handoff)?fresh.handoff:null;
    const tripSeq=Math.max(...trips.map(trip=>Number(trip.id.slice(2))));
    selectedTab='dispatch';
    rosterFilter='All';
    change('Copy schedule from Live Driver',()=>{
      state={...fresh,liveDemoReceipt:id,serviceDate,trips,tripSeq,selected,handoff};
    });
  }
})();
