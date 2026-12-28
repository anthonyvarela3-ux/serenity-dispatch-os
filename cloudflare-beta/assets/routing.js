(() => {
  const quotes = new Map(), FLAG = STORE + '_routing_enabled';
  let locating=false,unlocked=false,enabled=false,verified=false,busy=false,forgetting=false;
  let sessionChecked=false,sessionCheck=null;
  let message='Checking Google routing connection…',usage=null;
  let gps=null,gpsWatch=null,errors=0,lastChecked='',lastCheckedAt=0,manifestVersion=0,needsRefresh=false,pendingStatus=null;
  let latestTraffic=null, pendingStart=false, pendingPreview=false, previewKey=null, lastPreviewKey=null, blockedUntil=0, limitReason=null, renderPending=false;
  const trafficClock=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',hour:'numeric',minute:'2-digit'});
  function freshnessText(now){
    if(locating)return 'Getting device location for traffic…';
    if(busy)return 'Updating traffic for remaining runs…';
    const detail=message||(enabled?'No route refresh yet':'Routing paused or disconnected');
    if(!enabled||!latestTraffic||latestTraffic.serviceDate!==date())return 'Traffic last updated: — · '+detail;
    const minutes=Math.max(0,Math.floor((now-latestTraffic.at)/60000));
    const age=minutes===0?'just now':minutes<60?minutes+' min ago':Math.floor(minutes/60)+'h '+minutes%60+'m ago';
    return (date()>localServiceDate()?'Forecast checked for '+date()+': ':'Traffic last updated: ')+trafficClock.format(latestTraffic.at)+' · '+age+
      (message?' · '+message:needsRefresh?' · Manifest changed':'');
  }
  const status = () => {
    const freshness=$('etaFreshness');
    if(freshness)freshness.textContent=freshnessText(Date.now());
    const compact=$('etaQuickLabel');
    if(compact){const limited=limitReason==='GOOGLE_QUOTA_EXCEEDED'||limitReason==='RATE_LIMIT_EXCEEDED'||limitReason==='DAILY_ROUTE_LIMIT'||limitReason==='ROUTE_RATE_LIMIT';compact.textContent=busy?'Updating':limited?'Traffic limited':errors?'Traffic check failed':enabled&&(verified||latestTraffic)?(latestTraffic?.serviceDate===date()?(Date.now()-latestTraffic.at>1800000?'Saved ':date()>localServiceDate()?'Forecast ':'Traffic ')+trafficClock.format(latestTraffic.at):'Traffic ready'):'Saved estimates';compact.dataset.limited=String(limited);}
    const snapshot=enabled&&lastCheckedAt>0;
    const older=snapshot&&[...quotes.values()].some(q=>Date.now()-q.fetchedAt>(q.remaining?10:30)*60000);
    const location=locationNow()?'Device location ready.':gpsWatch==null?'Location off; active rides use logged departure times.':'Waiting for a usable device location.';
    $('routingStatus').textContent=message||(snapshot?'Google Routes connected · Last traffic check '+lastChecked+'. Arrival and Finish Run buttons refresh the current and next legs. '+location+(older?' Some saved Google times are older than 30 minutes; refresh for current traffic.':''):
      enabled?'Arrival and finish traffic checks are ready. Refresh Traffic checks the full remaining schedule. '+location:'Google routing paused. Saved travel assumptions remain available.');
    $('routingBrief').textContent=busy?'Refreshing Google travel estimates…':errors?'Traffic check failed · Manual retry available':snapshot?'Google traffic on arrival/finish · Checked '+lastChecked+(needsRefresh?' · Manifest changed':older?' · Older saved estimates':'')+(locationNow()?' · GPS ready':' · Logged locations'):'Traffic on arrival/finish · '+(unlocked?'Ready when routing is enabled':'Connect Google Routing when ready');
    $('routingConnect').textContent=enabled?'Pause Google Routing':unlocked?'Start Google Routing':'Connect Google Routing';
    $('routingRefresh').hidden=!unlocked;
    $('routingConnect').disabled=forgetting;
    $('routingRefresh').disabled=busy||locating||forgetting;
    const forget=$('routingForget');
    forget.hidden=!unlocked;
    forget.disabled=busy||locating||forgetting;
    const update=$('updateEtas');
    if(update){update.disabled=busy||locating||forgetting;update.textContent=locating?'Getting location…':busy?'Updating ETAs…':'Update ETAs';}
    $('routingLocation').hidden=!unlocked;
    $('routingLocation').textContent=gpsWatch==null?'Use iPad Location':'Stop Location';
    const currentUsage=usage&&(!usage.date||usage.date===localServiceDate());
    const left=currentUsage?Math.max(0,usage.remaining??usage.limit-usage.used):null;
    const minuteUsed=currentUsage&&Number.isFinite(usage.minuteUsed)?(Date.now()<usage.minuteResetAt?usage.minuteUsed:null):null;
    const brief=$('etaBudgetBrief');
    if(brief)brief.textContent=currentUsage?'ADS: '+usage.used+'/'+usage.limit+' used · '+left+' left today':'ADS requests: balance unavailable';
    if($('routingDailyUsed'))$('routingDailyUsed').textContent=currentUsage?usage.used+' / '+usage.limit:'— / 150';
    if($('routingDailyLeft'))$('routingDailyLeft').textContent=left??'—';
    if($('routingMinuteUsage'))$('routingMinuteUsage').textContent='ADS per-minute limit: '+(minuteUsed==null?'20 attempts; check balance for current count.':minuteUsed+' / '+usage.minuteLimit+' used · '+(usage.minuteLimit-minuteUsed)+' left this minute.')+' Daily budget resets at midnight Eastern.';
    if($('routingNextCost'))$('routingNextCost').textContent='Next full schedule check: up to '+estimatedRequests()+' route attempts'+(date()===localServiceDate()?' (Update ETAs may also check up to '+state.trips.filter(t=>!t.outcome&&t.status===0).length+' additional device-to-pickup routes).':'. Uses the manifest date and predicted departure times, not tonight’s traffic.');
    if($('routingGoogleLimit'))$('routingGoogleLimit').textContent='Google project quota: '+(limitReason==='GOOGLE_QUOTA_EXCEEDED'?'Google rejected the last check (HTTP 429). ':'')+'Google’s separate limits and remaining requests are not available here; check the Google Cloud Console.';
    $('routingUsage').textContent='ADS counts attempted Google routes, including rejected requests. Arrived at Pickup, Arrived at Drop-Off and Finish Run check up to 2 relevant routes, then recalculate all later ETAs. An unverified session also needs 1 connection test. Manifest import checks the remaining schedule automatically when routing is enabled. Refresh Traffic checks the full remaining schedule. Other status steps, timers, GPS, Back and Undo make no traffic requests. Checking the request balance does not use route requests.';

  };
  const date = () => state.serviceDate||localServiceDate();
  function manifestKey(){
    return JSON.stringify([date(),morningStartAddress(),routeOrder().map(t=>[t.id,t.scheduled,t.scheduledDrop,t.pickupArea,t.dropArea,t.status,t.outcome])]);
  }
  // Only retain fixed-stop forecasts for this tab. Never cache a GPS origin.
  const forecastKey=FLAG+'_tab_forecast_v1';
  function clearForecast(){try{sessionStorage.removeItem(forecastKey)}catch{}}
  function saveForecast(){
    try{
      const legs=[...quotes].filter(([id,q])=>!q.remaining&&q.serviceDate===date()&&
        /^(ride|connection):/.test(id)&&typeof JSON.parse(q.signature)[1]==='string')
        .map(([id,q])=>[id,q.signature,q.minutes,q.fetchedAt,q.departMinute,q.trafficAware]);
      sessionStorage.setItem(forecastKey,JSON.stringify({key:manifestKey(),at:lastCheckedAt,legs}));
    }catch{}
  }
  function restoreForecast(){
    try{
      const stored=JSON.parse(sessionStorage.getItem(forecastKey));
      if(!stored||stored.key!==manifestKey()||!Number.isFinite(stored.at)||stored.at>Date.now()||
          Date.now()-stored.at>24*3600000||!stored.legs.length)return;
      for(const [id,signature,minutes,fetchedAt,departMinute,trafficAware] of stored.legs){
        if(!Number.isFinite(minutes)||minutes<0||!Number.isFinite(fetchedAt)||!Number.isFinite(departMinute))continue;
        quotes.set(id,{signature,minutes,fetchedAt,departMinute,trafficAware,remaining:false,serviceDate:date()});
      }
      if(!quotes.size)return;
      latestTraffic={at:stored.at,serviceDate:date()};lastCheckedAt=stored.at;
      lastChecked=trafficClock.format(stored.at);lastPreviewKey=stored.key;
      message='Saved traffic forecast from '+lastChecked+'. Tap Update ETAs for a new check.';
      render(true);
    }catch{}
  }
  function estimatedRequests(){
    const trips=routeOrder().filter(t=>!t.outcome&&t.status!==6),origins=approachOrigins();
    let count=state.trips.filter(t=>filterStatus(t)==='Completed'&&tripRevenue(t).cents==null).length;
    for(const t of trips){
      const origin=origins.get(t.id);
      if(t.status<2&&originFor(t,origin).from&&!connectionTo(t,origin).sameStop)count++;
      if(t.status<5&&t.pickupArea&&t.dropArea)count++;
    }
    return count+(count&&!verified?1:0);
  }
  function departureISO(minutes) {
    const [y,m,d]=date().split('-').map(Number), desired=Date.UTC(y,m-1,d)+Math.round(minutes)*60000;
    let utc=desired;
    const formatter=new Intl.DateTimeFormat('en-GB',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
    for(let i=0;i<2;i++){
      const parts=Object.fromEntries(formatter.formatToParts(new Date(utc)).map(p=>[p.type,p.value]));
      utc+=desired-Date.UTC(+parts.year,+parts.month-1,+parts.day,+parts.hour,+parts.minute,+parts.second);
    }
    return new Date(Math.max(Date.now()+3000,utc)).toISOString();
  }
  function locationNow() {
    return gps&&Date.now()-gps.at<90000&&gps.accuracy<=250?{latitude:gps.latitude,longitude:gps.longitude}:null;
  }
  function originFor(t,origin) {
    const current=locationNow();
    if(t.status===1&&current)return {from:current,remaining:true};
    if(origin){
      const pickup=origin.endsWith(':pickup'),id=pickup?origin.slice(0,-7):origin;
      const previous=state.trips.find(p=>p.id===id)||(Array.isArray(state.cancellationArchive)?state.cancellationArchive.find(p=>p.id===id):null);
      return {from:previous?.[pickup?'pickupArea':'dropArea'],remaining:false};
    }
    return {from:morningStartAddress(),remaining:false};
  }
  function rideFrom(t) {
    const current=locationNow();
    return t.status>=3&&t.status<5&&current?{from:current,remaining:true}:{from:t.pickupArea,remaining:false};
  }
  function signatureFor(from,to) {
    const f=typeof from==='string'?from.trim().toLowerCase():from?[Math.round(from.latitude*1000)/1000,Math.round(from.longitude*1000)/1000]:null;
    return JSON.stringify([date(),f,String(to??'').trim().toLowerCase()]);
  }
  function quote(id,from,to,remaining) {
    if(!enabled||(!verified&&!latestTraffic))return null;
    const q=quotes.get(id),sig=signatureFor(from,to);
    if(!q||q.remaining!==remaining)return null;
    if(remaining?(q.destination!==to||q.serviceDate!==date()):q.signature!==sig)return null;
    // Keep measured travel durations between explicit checks; old quotes are
    // estimates, rather than silently reverting to generic driving minutes.
    const stale=Date.now()-q.fetchedAt>(remaining?10:30)*60000;
    return {...q,stale,rough:stale||!q.trafficAware,google:!stale&&!!q.trafficAware};
  }
  const friendly = code => ({
    KEY_NOT_MATCHED:'That key does not match the secret saved in Cloudflare.',
    ROUTING_LOCKED:'Routing session expired. Connect Google Routing again.',
    GOOGLE_ACCESS_DENIED:'Google rejected the request. Check project billing, Routes API and key restrictions.',
    GOOGLE_QUOTA_EXCEEDED:'Google quota reached. Rough estimates remain available.',
    DAILY_ROUTE_LIMIT:'Daily 150-request limit reached. Existing quotes expire into rough estimates.',
    ROUTE_RATE_LIMIT:'Request rate limit reached. Wait one minute, then tap Refresh Traffic once. There are no automatic retries.',
    GOOGLE_NO_ROUTE:'Google could not find a route. Check the trip addresses.',
    GOOGLE_UNAVAILABLE:'Google is temporarily unavailable. Rough estimates remain available.',
    GOOGLE_INVALID_RESPONSE:'Google returned an unreadable response. Rough estimates remain available.',
    INVALID_REQUEST:'Check the pickup and drop-off addresses for this route.',
    BUDGET_NOT_CONFIGURED:'Routing usage protection is not ready.',
  }[code]||'Traffic update unavailable. Rough estimates remain available.');
  function failureMessage(data) {
    const detail=data.diagnostic||{},reason=detail.reason;
    const explanations={
      API_KEY_INVALID:'Google says the saved API key is invalid. Copy the complete key from Google Credentials into the Cloudflare runtime secret, then reconnect with that same value.',
      API_KEY_EXPIRED:'Google says the saved API key has expired. Check the key in Google Credentials.',
      API_KEY_NOT_FOUND:'Google cannot find the saved API key. Check the complete value in Google Credentials.',
      BILLING_DISABLED:'Google says billing is disabled for this project. Link an active billing account to the project.',
      SERVICE_DISABLED:'Google says Routes API is disabled for the project that owns this key. Enable Routes API in that project.',
      API_KEY_SERVICE_BLOCKED:'This key’s API restrictions block Routes API. Allow Routes API in Google Credentials.',
      API_KEY_HTTP_REFERRER_BLOCKED:'This key requires a website referrer. ADS sends route requests from its Cloudflare server, so that restriction is blocking Google.',
      API_KEY_IP_ADDRESS_BLOCKED:'This key’s IP restrictions block the Cloudflare server’s route request.',
      API_KEY_ANDROID_APP_BLOCKED:'This key is restricted to an Android app. ADS sends requests from its Cloudflare server.',
      API_KEY_IOS_APP_BLOCKED:'This key is restricted to an iOS app. ADS sends requests from its Cloudflare server.',
      PROJECT_DELETED:'Google says the key’s project has been deleted.',
      CONSUMER_INVALID:'Google could not validate the project associated with this key.',
      RATE_LIMIT_EXCEEDED:'Google’s request rate limit was reached. Rough estimates remain available.',
      QUOTA_EXCEEDED:'Google’s project quota was reached. Rough estimates remain available.',
    };
    let explanation=explanations[reason]||friendly(data.error);
    const fields=['departureTime','origin','destination','routingPreference','travelMode','languageCode','regionCode','units','fieldMask'];
    if(!explanations[reason]&&detail.status==='INVALID_ARGUMENT')
      explanation='Google rejected the route request'+(fields.includes(detail.field)?' ('+detail.field+')':'')+'. Rough estimates remain available.';
    const codes=[];
    if(Number.isInteger(data.upstreamStatus)&&data.upstreamStatus>=400&&data.upstreamStatus<=599)codes.push('HTTP '+data.upstreamStatus);
    if(explanations[reason])codes.push(reason);
    else if(['INVALID_ARGUMENT','UNAUTHENTICATED','PERMISSION_DENIED','RESOURCE_EXHAUSTED','FAILED_PRECONDITION','NOT_FOUND','INTERNAL','UNAVAILABLE','DEADLINE_EXCEEDED'].includes(detail.status))codes.push(detail.status);
    return explanation+(codes.length?' Diagnostic: '+codes.join(' · ')+'.':'');
  }
  async function api(path,body) {
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),12000);
    try{
      const response=await fetch(path,{method:body===undefined?'GET':'POST',credentials:'same-origin',signal:controller.signal,
        headers:body===undefined?{}:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
      const data=await response.json();
      if(data.usage)usage=data.usage;
      else if(Number.isFinite(data.used)&&Number.isFinite(data.limit))usage=data;
      if(!response.ok){const error=new Error(failureMessage(data));error.code=data.error;throw error;}
      return data;
    }catch(error){
      if(controller.signal.aborted)throw Error('Traffic request timed out. Try Update ETAs again.');
      if(!error.code)throw Error('Traffic connection unavailable. Use saved estimates or try Update ETAs again.');
      throw error;
    }finally{clearTimeout(timeout);}
  }
  async function requestQuote(id,from,to,depart,remaining,force=false) {
    if(!from||!to||typeof to!=='string'||/^(Public test pickup|Public test destination)$/.test(to))return;
    const signature=signatureFor(from,to),existing=quotes.get(id);
    // Adjacent Arrived / Finished taps often describe
    // the same journey. Reuse its just-fetched quote instead of paying twice.
    if(force==='status'&&existing?.signature===signature&&existing.remaining===remaining&&Date.now()-existing.fetchedAt<5000&&Math.abs(existing.departMinute-depart)<1)return;
    if(!force&&existing?.signature===signature&&existing.remaining===remaining&&Date.now()-existing.fetchedAt<20*60000&&Math.abs(existing.departMinute-depart)<15)return;
    const version=manifestVersion;
    const data=await api('/api/routes',{origin:from,destination:to,departureTime:departureISO(depart)});
    if(version!==manifestVersion)return;
    latestTraffic={at:Date.now(),serviceDate:date()};
    quotes.set(id,{...data,signature,remaining,destination:to,serviceDate:date(),departMinute:depart,asOfMinute:currentTime()});
    if(id.startsWith('ride:')&&!remaining&&Number.isFinite(data.miles)&&data.miles>=0){
      const trip=state.trips.find(t=>t.id===id.slice(5));
      if(trip&&trip.pickupArea===from&&trip.dropArea===to){
        trip.loadedRoute={pickup:from,dropoff:to,miles:data.miles};
        persist();
      }
    }
  }
  function checkSession(){
    if(sessionCheck)return sessionCheck;
    sessionCheck=api('/api/routing/status').then(data=>{
      sessionChecked=true;unlocked=data.unlocked;
      try{enabled=unlocked&&localStorage.getItem(FLAG)==='true';}catch{}
      message=!data.configured?'The private Google routing setup is incomplete.':
        unlocked?'':'Connect Google Routing to authorize this browser.';
      return true;
    }).catch(()=>{
      message='Google routing connection unavailable. Saved estimates remain in use.';
      return false;
    }).finally(()=>{sessionCheck=null;status();});
    return sessionCheck;
  }
  async function probe() {
    const data=await api('/api/routing/probe',{});
    verified=true;usage=data.usage;errors=0;
  }
  function statusRoutes(id,trips) {
    const order=routeOrder(),event=order.find(t=>t.id===id);
    if(!event)return new Set();
    const after=order.slice(order.indexOf(event)+1);
    const focus=!event.outcome&&event.status<5?event:after.find(t=>!t.outcome&&t.status<5);
    if(!focus)return new Set();
    const selected=new Set(),origins=approachOrigins(),origin=origins.get(focus.id);
    if(focus.status<2&&!connectionTo(focus,origin).sameStop&&originFor(focus,origin).from)selected.add('connection:'+focus.id);
    selected.add('ride:'+focus.id);
    if(selected.size<2){
      const next=trips[trips.indexOf(focus)+1];
      if(next&&next.status<2&&!connectionTo(next,origins.get(next.id)).sameStop&&originFor(next,origins.get(next.id)).from)selected.add('connection:'+next.id);
    }
    return selected;
  }
  async function cycle(eventId=null, includeLeaveNow=false, preview=false, startOnly=false) {
    if(busy||forgetting||!enabled||!unlocked||document.visibilityState==='hidden')return;
    if(blockedUntil>Date.now()){status();return;}
    if(usage?.date===localServiceDate()&&usage.remaining===0){
      limitReason='DAILY_ROUTE_LIMIT';message='ADS daily request limit reached. Rough estimates remain available until midnight Eastern.';status();return;
    }
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date())||date()<localServiceDate()) {
      message='This manifest is for an earlier date. Google routing is paused.';status();return;
    }
    const trips=routeOrder().filter(t=>!t.outcome&&t.status!==6);
    if(!trips.length&&!state.trips.some(t=>filterStatus(t)==='Completed'&&tripRevenue(t).cents==null)){errors=0;message='All runs are closed. No Google requests were needed.';status();return;}
    const first=trips[0];
    const eligibleStart=first&&first.status===0&&!approachOrigins().get(first.id)&&morningStartAddress();
    if(startOnly&&!eligibleStart)return;
    const selected=startOnly?new Set(['connection:'+first.id]):eventId?statusRoutes(eventId,trips):null;
    if(selected&&!selected.size&&!state.trips.some(t=>t.id===eventId&&filterStatus(t)==='Completed'&&tripRevenue(t).cents==null))return;
    const version=manifestVersion;
    busy=true;status();
    let skipped=0;
    async function quoteLeg(...args){
      try{await requestQuote(...args);}
      catch(error){
        if(!['GOOGLE_NO_ROUTE','INVALID_REQUEST'].includes(error.code))throw error;
        skipped++;
      }
    }
    try {
      if(!verified)await probe();
      const completedMissing=state.trips.filter(t=>filterStatus(t)==='Completed'&&tripRevenue(t).cents==null&&(!eventId||t.id===eventId));
      const backfill=eventId?completedMissing[0]:null;
      if(backfill&&selected.size>=2)selected.delete([...selected].at(-1));
      for(const trip of (startOnly?[]:eventId?(backfill?[backfill]:[]):completedMissing)){
        if(version!==manifestVersion)return;
        const departure=trip.actual?.['En Route to Drop-Off']??currentTime();
        await quoteLeg('ride:'+trip.id,trip.pickupArea,trip.dropArea,Math.max(currentTime(),departure),false);
      }
      const origins=approachOrigins();
      for(const t of trips){
        if(version!==manifestVersion)return;
        if(t.outcome||t.status===6)continue;
        let p=project()[t.id],origin=origins.get(t.id),approach=originFor(t,origin);
        const leg=p.connection?.fromDevice?connectionTo(t,origin):p.connection;
        if((!selected||selected.has('connection:'+t.id))&&t.status<2&&(!leg?.sameStop||approach.remaining)&&approach.from){
          const departure=t.status===1?currentTime():Math.max(currentTime(),(p.pickup??t.scheduled)-leg.minutes);
          await quoteLeg('connection:'+t.id,approach.from,t.pickupArea,departure,approach.remaining,eventId?'status':preview||startOnly?false:true);
        }
        if(version!==manifestVersion)return;
        p=project()[t.id];
        if((!selected||selected.has('ride:'+t.id))&&t.status<5){
          const ride=rideFrom(t),departure=t.status>=3?currentTime():(p.pickup??t.scheduled)+boardingMinutes;
          await quoteLeg('ride:'+t.id,ride.from,t.dropArea,departure,ride.remaining,eventId?'status':preview?false:true);
        }
      }
      const leaveNowOrigin=includeLeaveNow&&date()===localServiceDate()&&
        !trips.some(t=>t.status===1||t.status>=3)?locationNow():null;
      if(leaveNowOrigin){
        for(const trip of trips.filter(t=>t.status===0)){
          if(version!==manifestVersion)return;
          await quoteLeg('leave-now:'+trip.id,leaveNowOrigin,trip.pickupArea,currentTime(),false);
        }
      }
      if(version!==manifestVersion)return;
      lastCheckedAt=Date.now();
      lastChecked=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',hour:'numeric',minute:'2-digit'}).format(new Date(lastCheckedAt));
      needsRefresh=false;
      message=skipped?skipped+' '+(skipped===1?'route needs':'routes need')+' an address check. Saved estimates are in use for those legs.':'';
      errors=skipped;limitReason=null;blockedUntil=0;
      if(preview&&!skipped)lastPreviewKey=previewKey;
      if(!skipped&&enabled)saveForecast();
    }catch(error){
      if(version!==manifestVersion)return;
      errors++;message=error.message;
      if(['GOOGLE_QUOTA_EXCEEDED','ROUTE_RATE_LIMIT','DAILY_ROUTE_LIMIT'].includes(error.code)){
        limitReason=error.code;
        if(error.code!=='DAILY_ROUTE_LIMIT'){blockedUntil=Date.now()+60000;message+=' Wait at least one minute before another attempt. No automatic retry.';}
        pendingPreview=false;pendingStatus=null;pendingStart=false;
      }
      if(error.code==='ROUTING_LOCKED'){unlocked=false;verified=false;enabled=false;}
    }finally{
      busy=false;status();
      if(document.visibilityState!=='hidden'&&$('modalRoot').hidden&&!activePointers.size){renderPending=false;render(true);}
      else renderPending=true;
      // A deliberate new step during an in-flight check replaces its remainder.
      // Drain only that latest step, never a timer retry or a queue of old taps.
      const next=pendingStatus;pendingStatus=null;
      if(pendingPreview){pendingPreview=false;pendingStart=false;await autoPreview();}
      else if(next)await cycle(next);
      else if(pendingStart){pendingStart=false;await refreshStartingPoint();}
    }
  }
  async function autoPreview(){
    if(!sessionChecked&&!await checkSession())return;
    if(!enabled||!unlocked){message='Manifest saved. Enable Google Routing for forecast estimates.';status();return;}
    if(document.visibilityState==='hidden'){
      const version=manifestVersion;
      function resume(){
        if(document.visibilityState==='hidden')return;
        document.removeEventListener('visibilitychange',resume);
        if(version===manifestVersion&&enabled&&unlocked)void autoPreview();
      }
      document.addEventListener('visibilitychange',resume);
      message='Manifest saved. Traffic will update when you return.';status();return;
    }
    if(forgetting||blockedUntil>Date.now())return;
    previewKey=manifestKey();
    if(lastPreviewKey===previewKey&&quotes.size&&Date.now()-lastCheckedAt<15*60000){
      needsRefresh=false;message='Manifest unchanged. Existing estimates retained.';status();return;
    }
    if(busy){pendingPreview=true;return;}
    await cycle(null,false,true);
  }
  async function refreshStartingPoint(){
    if(!sessionChecked&&!await checkSession())return;
    if(!enabled||!unlocked)return;
    if(busy){pendingStart=true;return;}
    await cycle(null,false,false,true);
  }
  routingProvider={
    ride:t=>{const from=rideFrom(t);return quote('ride:'+t.id,from.from,t.dropArea,from.remaining);},
    connection:(t,origin)=>{
      const id='connection:'+t.id;
      const from=originFor(t,origin);
      if(t.status===1){
        // Keep the measured route as the position ages during this pickup leg.
        const remaining=quote(id,from.from,t.pickupArea,true);
        const departed=t.actual['En Route to Pickup'];
        if(remaining&&(!Number.isFinite(departed)||remaining.asOfMinute>=departed))return remaining;
      }
      return from.remaining?null:quote(id,from.from,t.pickupArea,false);
    },
    leaveNow:t=>{
      const from=locationNow();
      if(!from)return null;
      const result=quote('leave-now:'+t.id,from,t.pickupArea,false);
      return result&&Date.now()-result.fetchedAt<=10*60000?result:null;
    },
    tick(){status();},
    takePendingRender(){const pending=renderPending;renderPending=false;return pending;},
    invalidate(){manifestVersion++;pendingStatus=null;pendingPreview=false;pendingStart=false;lastPreviewKey=null;},
    statusChanged(id){
      const trip=state.trips.find(t=>t.id===id);
      if(!trip||![2,5,6].includes(trip.status))return;
      if(!enabled||!unlocked||!usesDeviceTime()||date()!==localServiceDate()||document.visibilityState==='hidden')return;
      manifestVersion++;
      if(busy){pendingStatus=id;return;}
      return cycle(id);
    },
    refresh:(includeLeaveNow=false)=>{enabled=true;try{localStorage.setItem(FLAG,'true');}catch{}return cycle(null,includeLeaveNow);},
    manifestChanged(auto=false){
      manifestVersion++;pendingStatus=null;pendingPreview=false;pendingStart=false;needsRefresh=true;
      if(auto){message='Manifest saved. Preparing route forecast…';status();return autoPreview();}
      lastPreviewKey=null;message='Manifest changed. Tap Update ETAs for current traffic.';status();
    },
  };
  $('routingConnect').onclick=async()=>{
    if(!sessionChecked&&!await checkSession())return;
    if(forgetting)return;
    if(enabled){manifestVersion++;pendingPreview=false;pendingStart=false;lastPreviewKey=null;enabled=false;verified=false;lastCheckedAt=0;latestTraffic=null;quotes.clear();clearForecast();try{localStorage.setItem(FLAG,'false');}catch{}message='Google routing paused. Saved travel assumptions are in use.';status();render(true);return;}
    if(unlocked){enabled=true;try{localStorage.setItem(FLAG,'true');}catch{}message='';status();render(true);return;}
    modal('Connect Google Routing',
      '<p>Enter the Google Routes key saved in Cloudflare to authorize this browser.</p>'+
      '<label for="routingUnlockKey">Private Routes API key</label><input id="routingUnlockKey" type="password" autocomplete="off" autocapitalize="none" spellcheck="false">'+
      '<label class="guidance-check" style="margin-top:12px"><input id="routingRemember" type="checkbox" checked> Remember this browser for 30 days</label>'+
      '<p class="micro muted">ADS saves the connection in a secure cookie. The key stays out of browser storage and exported manifests. Leave the box unchecked on a shared device for an 18-hour connection.</p><p id="routingUnlockError" role="alert"></p>',
      '<button class="btn primary" id="routingUnlockSubmit">Unlock and Test Connection</button><button class="btn" id="closeModal">Cancel</button>');
    $('routingUnlockSubmit').onclick=async()=>{
      const input=$('routingUnlockKey'),key=input.value.trim();
      const submit=$('routingUnlockSubmit'),feedback=$('routingUnlockError');
      if(!key){feedback.textContent='Paste your Routes API key.';return;}
      input.value='';submit.disabled=true;feedback.textContent='';
      try{
        await api('/api/routing/unlock',{key,rememberBrowser:$('routingRemember').checked});
        unlocked=true;enabled=true;verified=false;
        try{localStorage.setItem(FLAG,'true');}catch{}
        if($('routingUnlockSubmit')===submit)closeModal();
        await cycle();
      }catch(error){feedback.textContent=error.message;submit.disabled=false;}
    };
  };
  $('routingForget').onclick=async()=>{
    if(busy||locating||forgetting||!unlocked)return;
    forgetting=true;status();
    try{
      await api('/api/routing/lock',{});
      manifestVersion++;pendingStatus=null;pendingPreview=false;pendingStart=false;lastPreviewKey=null;unlocked=false;enabled=false;verified=false;
      lastCheckedAt=0;latestTraffic=null;quotes.clear();clearForecast();usage=null;errors=0;blockedUntil=0;limitReason=null;
      try{localStorage.setItem(FLAG,'false');}catch{}
      message='Routing connection removed from this browser.';render(true);
    }catch{message='Could not remove the routing connection. Try again.';}
    finally{forgetting=false;status();}
  };
  $('routingRefresh').onclick=()=>routingProvider.refresh();
  if($('routingCheckUsage'))$('routingCheckUsage').onclick=async()=>{
    if(busy||forgetting)return;
    try{const data=await api('/api/routing/status');unlocked=data.unlocked;if(!unlocked){enabled=false;usage=null;message='Connect Google Routing to see the request balance.';}}
    catch(error){message=error.message;}
    status();
  };
  const updateEtas=$('updateEtas');
  if(updateEtas)updateEtas.onclick=async()=>{
    if(!sessionChecked&&!await checkSession())return;
    if(busy||locating||forgetting)return;
    if(!unlocked)return $('routingConnect').onclick();
    const today=date()===localServiceDate();
    const needsLocation=routeOrder().some(t=>!t.outcome&&[0,1,3,4].includes(t.status));
    if(today&&usesDeviceTime()&&needsLocation&&!locationNow()&&navigator.geolocation?.getCurrentPosition){
      let timeout;
      locating=true;status();
      try{
        const position=await new Promise(resolve=>{
          timeout=setTimeout(()=>resolve(null),5000);
          navigator.geolocation.getCurrentPosition(resolve,()=>resolve(null),
            {enableHighAccuracy:true,maximumAge:15000,timeout:4500});
        });
        if(position?.coords.accuracy<=250)gps={
          latitude:position.coords.latitude,longitude:position.coords.longitude,
          accuracy:position.coords.accuracy,at:position.timestamp??Date.now()
        };
      }catch{
        // Route from the last logged stop if a device fix is unavailable.
      }finally{
        clearTimeout(timeout);
        locating=false;status();
      }
    }
    await routingProvider.refresh(true);
  };
  $('routingLocation').onclick=()=>{
    if(gpsWatch!=null){navigator.geolocation.clearWatch(gpsWatch);gpsWatch=null;gps=null;message='Location off. Active estimates use logged departure times.';status();render(true);return;}
    if(!navigator.geolocation){message='Location is unavailable in this browser.';status();return;}
    gpsWatch=navigator.geolocation.watchPosition(position=>{
      gps={latitude:position.coords.latitude,longitude:position.coords.longitude,accuracy:position.coords.accuracy,at:Date.now()};
      if(!errors)message='';status();
      if(document.visibilityState!=='hidden'&&$('modalRoot').hidden&&!activePointers.size)render(true);
    },()=>{if(gpsWatch!=null)navigator.geolocation.clearWatch(gpsWatch);gpsWatch=null;gps=null;message='Device location unavailable. Logged trip locations remain in use.';status();},
    {enableHighAccuracy:true,maximumAge:30000,timeout:15000});
    message='Waiting for the iPad location permission and a position. Tap Refresh Traffic when ready to request a route.';status();
  };
  const startMode=$('routingStartMode'),startLabel=$('routingStartLabel'),startInput=$('routingGarage'),startFeedback=$('routingStartFeedback');
  function showStartingAddress(){
    const home=startMode.value==='home';
    startLabel.textContent=home?'Home starting address':'Garage starting address';
    startInput.value=home?state.settings.homeStartAddress??'':state.settings.garageAddress??'';
    startFeedback.textContent='Currently saved: '+(morningStartMode()==='home'?'Home':'Garage')+(morningStartAddress()?' · Address saved':' · No address saved');
  }
  startMode.value=morningStartMode();showStartingAddress();
  startMode.onchange=showStartingAddress;
  $('routingSaveGarage').onclick=async()=>{
    const mode=startMode.value==='home'?'home':'garage',value=startInput.value.trim();
    if(value.length>350){startFeedback.textContent='Please shorten the starting address.';return;}
    if(mode==='home'&&!value){startFeedback.textContent='Enter your home starting address before saving.';return;}
    const field=mode==='home'?'homeStartAddress':'garageAddress';
    if(state.settings.startMode!==mode||value!==String(state.settings[field]??'')){
      change('Update morning starting point · '+(mode==='home'?'Home':'Garage'),()=>{state.settings.startMode=mode;state.settings[field]=value;});
      routingProvider.manifestChanged();
    }
    let saved=false;
    try{const stored=JSON.parse(localStorage.getItem(STORE));saved=stored?.settings?.startMode===mode&&String(stored.settings[field]??'')===value;}catch{}
    if(!saved&&mode==='garage'&&!state.settings.startMode&&value===morningStartAddress()){try{saved=String(JSON.parse(localStorage.getItem(STORE))?.settings?.garageAddress??'')===value;}catch{}}
    const label=(mode==='home'?'Home':'Garage')+' starting point';
    if(!saved){startFeedback.textContent=label+' applied, but browser storage could not confirm the save. Try again.';return;}
    startFeedback.textContent=label+' saved. '+(enabled&&unlocked&&value?'Checking your first-pickup route…':'Using a rough travel estimate until Google routing is available.');
    if(enabled&&unlocked&&value)await refreshStartingPoint();
    const first=firstDayTrip(),leg=first?connectionTo(first,null):null;
    startFeedback.textContent=label+' saved. '+(!first?'Import a manifest to calculate departure.':first.status!==0?'First run already started; future estimates will use the saved starting point.':leg?.google||leg?.sameStop?'First-pickup drive: '+leg.minutes+' min. Leave by '+fmt(planningDeparture())+'.':'First-pickup travel is still a rough '+(leg?.minutes??fallbackFirstDrive())+' min estimate. Leave by '+fmt(planningDeparture())+'. Check Google routing or refresh traffic for a verified estimate.');
    render(true);
  };
  void checkSession().then(ok=>{if(ok&&enabled&&!busy&&!quotes.size)restoreForecast();});
})();


