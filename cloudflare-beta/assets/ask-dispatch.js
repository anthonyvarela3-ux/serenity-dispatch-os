(() => {
  const dialog = $('askDispatch');
  const input = $('dispatchQuestion');
  const output = $('dispatchAnswer');
  const normalize = value => String(value ?? '').toLowerCase().match(/[a-z0-9]+/g)?.join(' ') ?? '';

  function answer(question) {
    const query = normalize(question);
    const includes = value => {
      const target = normalize(value);
      return target && (' ' + query + ' ').includes(' ' + target + ' ');
    };
    const wantsPay = /\b(pay|wage[s]?|earn\w*|salary|income|paid)\b|\bhow much\b.*\b(make|made)\b/.test(query);
    const wantsHours = /\b(hours worked|hours did|hours i|hours for|hours logged|shift hours|work hours|shift duration|how long.*work|how long.*shift)\b/.test(query) || /^(?:my )?hours$/.test(query);
    if (wantsPay || wantsHours) {
      const shift = revenue();
      if (shift.hours == null) return 'There’s no recorded shift start for this manifest. Use Start Shift to begin recording hours.';
      const hours = duration(Math.round(shift.hours * 60));
      const label = shift.shiftOpen ? 'Shift so far' : 'Recorded shift';
      return label + ' · ' + hours + (wantsPay ? ' · Estimated driver pay ' + money(shift.driver) : '') + '.';
    }
    const clock = forecastTime();
    const projected = project(clock);
    const trips = routeOrder();
    const remaining = trips.filter(trip => !trip.outcome && trip.status < 6);

    if (/\b(gap|gaps|downtime|dead time|break|free time)\b/.test(query)) {
      const gaps = remaining.map(trip => availableGap(trip, projected, clock)).filter(Boolean);
      return gaps.length ? gaps.map(gap =>
        (gap.projected || gap.rough ? 'Estimated ' : '') + duration(gap.minutes) +
        ' free from ' + fmt(gap.start) + ' to ' + fmt(gap.leaveBy) +
        ' before ' + gap.next + ', after allowing for travel and your pickup buffer.'
      ).join('\n') : 'No usable gap over 45 minutes is currently projected.';
    }
    if (/\b(remaining|left)\b/.test(query) && /\b(runs|trips|rides|pickups)\b/.test(query)) {
      return remaining.length + ' of ' + trips.length + ' runs remaining.';
    }

    const numberedRun = query.match(/\b(?:run|trip)\s+#?(\d+)\b/);
    let matches = trips.filter(trip => includes(trip.id));
    const numberedTrip = numberedRun && state.trips[Number(numberedRun[1])-1];
    if (!matches.length && numberedTrip) matches = [numberedTrip];
    const drop = /\b(drop off|dropoff|destination)\b/.test(query);
    if (!matches.length) matches = trips.filter(trip =>
      includes(trip.who) || includes(String(trip.who ?? '').split(/\s+/)[0]) ||
      includes(drop ? trip.dropArea : trip.pickupArea) || includes(trip.dropArea)
    );
    if (!matches.length && /\b(late|behind)\b/.test(query)) {
      matches = remaining.filter(trip => projected[trip.id]?.pickup > trip.scheduled);
      if (!matches.length) return 'No pickups with a known ETA are currently projected late.';
    }
    if (!matches.length && /\bnext\b/.test(query)) {
      const next = drop ? currentRide() ?? remaining[0] : remaining.find(trip => trip.status < 2);
      if (!next) return 'No upcoming ' + (drop ? 'drop-offs' : 'pickups') + '.';
      matches = [next];
    }
    if (!matches.length) return 'I couldn’t match that question. Try a trip number, a rider or town from the manifest, “next pickup,” “late pickups,” or “next gap.”';

    return matches.map(trip => {
      const estimate = projected[trip.id];
      const rider = selectedTab==='dispatch' ? runDisplayLabel(trip) : trip.id + ' · ' + trip.who;
      const label = rider + ' · ' + trip.kind;
      if (trip.outcome && trip.outcome !== 'Completed') return label + ' · ' + trip.outcome;
      if (estimate?.conflict || estimate?.orderPending) return label + ' · ETA pending confirmation of pickup order.';
      const pickup = trip.actual['Arrived at Pickup'];
      const dropoff = trip.actual['Arrived at Drop-Off'] ?? trip.actual.Finished;
      const timing = (actual, predicted, rough) => Number.isFinite(actual) ? fmt(actual) + ' actual' :
        Number.isFinite(predicted) ? fmt(predicted) + (rough ? ' rough estimate' : ' estimated') : 'time unavailable';
      return label + '\nPickup ' + timing(pickup, estimate?.pickup, estimate?.pickupRough) +
        ' (scheduled ' + fmt(trip.scheduled) + ')' +
        ' · Drop-off ' + timing(dropoff, estimate?.drop, estimate?.dropRough);
    }).join('\n\n');
  }

  // Only recognize explicit public-business questions; never forward the
  // conversational text (or a reason for visiting) to the Places provider.
  function stopIntent(question) {
    const text = String(question).trim().replace(/[?!]+$/, '');
    const match = text.match(/\b(?:near|close to|in the vicinity of|stop (?:at|by)|visit|go to|find|pass by|pick up (?:at|from)|swing by)\s+(?:a |an |the )?([a-z0-9][a-z0-9 &'.,-]{1,69}?)\s+(?:in|at)\s+([a-z][a-z .'-]{1,48}?)(?=\s+(?:at any point|at any time|anytime|at all|along (?:my|the) route|today|tomorrow|this (?:morning|afternoon|evening)|so|to|for|on|before|after|during|when|while)\b|[,.?!]|$)/i);
    if (!match) return null;
    return {place:match[1].trim(), town:match[2].trim()};
  }

  // Unlike the visual gap bars, short gaps are eligible, but a personal
  // stop must fit after both drives and the protected pickup lead.
  function stopWindows(dwell) {
    const clock=forecastTime(), plan=project(clock), order=routeOrder(), origins=approachOrigins(order);
    const windows=[];
    for (const next of order) {
      const after=plan[next.id], origin=origins.get(next.id);
      if(next.outcome || next.status!==0 || isIgnored(next) || !origin ||
         !after || after.conflict || after.orderPending || after.waitingForEta ||
         !Number.isFinite(after.pickup) || unresolvedPickups().has(next.scheduled)) continue;
      const atDoor=origin.endsWith(':pickup');
      const previous=state.trips.find(t=>t.id===(atDoor?origin.slice(0,-7):origin));
      const before=previous && plan[previous.id];
      if(!before || before.conflict || before.orderPending || before.waitingForEta ||
         before.overdueSince!=null || before.pickupOverdueSince!=null) continue;
      const actual=atDoor?previous.actual[previous.outcome]:previous.actual.Finished;
      if(!Number.isFinite(actual) && (!Number.isFinite(before.drop)||previous.status===5)) continue;
      const released=Number.isFinite(actual)?actual:Math.max(before.ready??before.drop,before.drop)+5;
      const start=Math.ceil(Math.max(clock,released));
      const target=Math.floor(next.scheduled-Math.max(10,pickupLeadMinutes(next)));
      const direct=after.connection?.minutes;
      if(!Number.isFinite(direct) || target-start-direct<dwell+5 || target>=1440 || target<0) continue;
      const to=next.pickupArea;
      const lastLocation=atDoor?previous.pickupArea:previous.dropArea;
      if(!lastLocation || !to || /^(Public test pickup|Public test destination)$/.test(to))continue;
      const latest=Number.isFinite(actual) && !order.some(t=>!t.outcome&&t.status>0&&t.status<6);
      const gps=latest?routingProvider?.personalStopLocation?.():null;
      windows.push({start,target,from:gps??lastLocation,to,direct,
        previous:'Run '+(state.trips.indexOf(previous)+1),next:'Run '+(state.trips.indexOf(next)+1),
        rough:!!before.dropRough||!!after.connection?.rough, assumption:latest&&!gps,
        available:target-start-direct});
    }
    return windows.sort((a,b)=>b.available-a.available||a.start-b.start);
  }

  const voice = $('voiceAskDispatch');
  const mute=$('muteAskDispatch'), submit=$('submitAskDispatch'), placesBox=$('dispatchPlaces'),
    choice=$('dispatchPlaceChoice'), map=$('dispatchStopMap'), dwellInput=$('dispatchStopMinutes');
  let listening=null, listenTimer=null, muted=false, pending=null, generation=0, places=[], windows=[];
  let voiceQuestion=false;
  const speaker=window.speechSynthesis;
  function say(text) {
    output.textContent=text;
    if (!muted && voiceQuestion && speaker && window.SpeechSynthesisUtterance) {
      try { speaker.cancel(); const utterance=new window.SpeechSynthesisUtterance(text);
        utterance.lang='en-US'; speaker.speak(utterance); } catch {}
    }
  }
  function stopVoice(abort=true) {
    clearTimeout(listenTimer); listenTimer=null;
    const previous=listening; listening=null;
    voice.textContent='🎙 Dictate';
    if(previous && abort) { try {previous.abort();} catch {} }
  }
  function clearRequest() {
    generation++; pending=null; places=[]; windows=[];
    submit.disabled=false; placesBox.hidden=true; map.hidden=true; map.removeAttribute('href');
  }
  function reset() {
    stopVoice(); clearRequest(); voiceQuestion=false;
    try {speaker?.cancel();} catch {}
    input.value=''; output.textContent='';
  }
  function fallback(message='No speech was captured.') {
    stopVoice();
    output.textContent=message+' Tap the question field or Keyboard mic, then the microphone on the iPad keyboard. You can also type.';
  }
  $('openAskDispatch').addEventListener('click', () => {
    reset(); dialog.showModal();
  });
  $('clearAskDispatch').addEventListener('click', reset);
  dialog.addEventListener('close', reset);
  $('keyboardAskDispatch').addEventListener('click', () => {
    stopVoice(); voiceQuestion=true; input.focus();
    output.textContent='Use the microphone on your keyboard, then tap Ask.';
  });
  mute.addEventListener('click',()=>{
    muted=!muted; mute.setAttribute('aria-pressed',String(muted));
    mute.textContent=muted?'🔇 Muted':'🔊 Read aloud';
    if(muted)try{speaker?.cancel();}catch{}
  });
  voice.addEventListener('click', () => {
    if(listening) {
      const previous=listening;
      clearTimeout(listenTimer);
      listenTimer=setTimeout(()=>{if(listening===previous)fallback('Dictation did not finish.');},3000);
      try {previous.stop(); output.textContent='Finishing dictation…';}catch{fallback();}
      return;
    }
    const SpeechRecognition=window.SpeechRecognition||window.webkitSpeechRecognition;
    if(!SpeechRecognition) {fallback('Browser dictation is unavailable.');input.focus();return;}
    let recognition;
    try{recognition=new SpeechRecognition();}catch{fallback('Browser dictation is unavailable.');return;}
    listening=recognition; voiceQuestion=true;
    recognition.lang='en-US'; recognition.interimResults=true; recognition.continuous=false;
    let captured=false;
    recognition.onstart=()=>{if(listening===recognition)output.textContent='Listening…';};
    recognition.onresult=event=>{
      if(listening!==recognition)return;
      const transcript=Array.from(event.results,result=>result[0]?.transcript??'').join(' ').trim().slice(0,240);
      if(!transcript)return;
      captured=true; input.value=transcript;
      output.textContent='Review your question and tap Ask.';
    };
    recognition.onend=()=>{
      if(listening!==recognition)return;
      if(!captured)fallback(); else{stopVoice(false);output.textContent='Review your question and tap Ask.';}
    };
    recognition.onerror=event=>{
      if(listening!==recognition)return;
      fallback(event?.error==='not-allowed'?'Microphone permission was denied.':'Browser dictation could not capture speech.');
    };
    listenTimer=setTimeout(()=>{
      if(listening!==recognition)return;
      if(captured){stopVoice();output.textContent='Review your question and tap Ask.';}
      else fallback('Dictation timed out.');
    },15000);
    try {
      voice.textContent='Stop dictation';output.textContent='Starting microphone…'; recognition.start();
    } catch {fallback('Browser dictation could not start.');}
  });
  const manifestSignature=()=>JSON.stringify([state.serviceDate,state.trips,state.settings.early]);
  const timeLabel=minutes=>fmt(minutes);
  function chosenDwell() {
    const value=Number(dwellInput.value);
    return Number.isInteger(value)&&value>=5&&value<=120?value:null;
  }
  function mapFor(place) {
    const query=new URLSearchParams({api:'1',query:place.address,query_place_id:place.id});
    map.href='https://www.google.com/maps/search/?'+query.toString(); map.hidden=false;
  }
  async function evaluatePlace(place, token, dwell, signature) {
    const outcomes=[];
    const valid=()=>token===generation && signature===manifestSignature();
    // Re-evaluate after any time spent choosing a location. Check no more
    // than 3 promising windows to avoid consuming dispatch's routing budget.
    windows=stopWindows(dwell);
    const candidates=windows.slice(0,3);
    if(!candidates.length){say('No usable between-run window is currently projected while protecting your 10-minute pickup buffer.');return;}
    for(const slot of candidates){
      if(!valid())return;
      output.textContent='Checking detour and pickup buffer…';
      const first=await routingProvider.personalStopRequest('route',{origin:slot.from,destination:place.address,depart:slot.start},2);
      if(!valid())return;
      if(!first.trafficAware||!Number.isFinite(first.minutes)||first.minutes<0)continue;
      const arrival=slot.start+first.minutes, leave=arrival+dwell;
      if(leave+5>slot.target)continue;
      const second=await routingProvider.personalStopRequest('route',{origin:place.address,destination:slot.to,depart:leave},1);
      if(!valid())return;
      if(!second.trafficAware||!Number.isFinite(second.minutes)||second.minutes<0)continue;
      // Five more minutes are reserved for uncertain parking/traffic.
      if(leave+second.minutes+5>slot.target)continue;
      outcomes.push({...slot,arrival,leave,nextArrival:leave+second.minutes,slack:slot.target-leave-second.minutes-5,
        totalDrive:first.minutes+second.minutes});
      break; // A useful verified window is enough; save requests for passenger routing.
    }
    if(!valid())return;
    if(!outcomes.length){
      say('I could not verify a stop that fits your pickup buffer in the '+candidates.length+' checked window(s).'+
        (windows.length>3?' Additional windows were not checked to conserve routing requests.':'')+' Your manifest is unchanged.');
      return;
    }
    // Do not return a recommendation that has become stale while querying.
    const best=outcomes.sort((a,b)=>a.start-b.start||b.slack-a.slack)[0];
    if(forecastTime()>best.start){say('The schedule advanced while I checked. Please tap Ask again for an updated result.');return;}
    mapFor(place);
    say('Possible stop: '+place.name+' · '+place.address+'\nAfter '+best.previous+', before '+best.next+
      '\nArrive around '+timeLabel(best.arrival)+'; leave by '+timeLabel(best.leave)+
      ' ('+dwell+' minutes inside). Estimated arrival at next pickup '+timeLabel(best.nextArrival)+
      '; protected target '+timeLabel(best.target)+'. Total driving via stop '+best.totalDrive+' min (about '+
      Math.max(0,best.totalDrive-best.direct)+' extra vs saved direct estimate).'+
      '\n'+best.slack+' min spare beyond the protected early-arrival and 5-minute extra buffer.'+
      (best.rough?' Earlier trip times are rough; recheck after finishing the run.':'')+
      (best.assumption?' Assumes you are still at the last logged stop.':'')+
      '\nGoogle Maps'+(place.attributions?.length?' · '+place.attributions.join(' · '):'')+' location; store/pharmacy hours and readiness are not verified. Confirm before leaving. No stop added.');
  }
  async function execute(question) {
    stopVoice(); clearRequest(); const token=generation;
    try{speaker?.cancel();}catch{}
    const intent=stopIntent(question);
    if(!intent){
      if(/\b(near|close to|in the vicinity of|stop at|stop by|visit|go to|find|swing by)\b/i.test(question)){
        say('For a public business, say its name and town, such as “Will I be near CVS in Brentwood today?”');
      }else say(answer(question));
      return;
    }
    const privateTarget=normalize(intent.place);
    if(state.trips.some(t=>[t.who,t.riderName,t.id].some(v=>normalize(v)===privateTarget || (normalize(v)&&normalize(v).split(' ')[0]===privateTarget)))){
      say('That name matches your manifest. For an outside stop, specify a public business name and town.');return;
    }
    const dwell=chosenDwell();
    if(dwell==null){say('Enter a stop duration between 5 and 120 minutes.');return;}
    if(/\btomorrow\b/i.test(question)||state.serviceDate!==localServiceDate()||!usesDeviceTime()){
      say('Personal-stop lookup currently checks today’s live manifest only.');return;
    }
    if(!routingProvider?.personalStopRequest){say('Public business routing is unavailable.');return;}
    windows=stopWindows(dwell);
    if(!windows.length){say('No usable between-run window is currently projected while protecting your 10-minute pickup buffer.');return;}
    const signature=manifestSignature(); pending={token,signature,dwell};submit.disabled=true;
    output.textContent='Looking up '+intent.place+' in '+intent.town+'…';
    try {
      const data=await routingProvider.personalStopRequest('places',intent,3);
      if(token!==generation)return;
      if(signature!==manifestSignature()){clearRequest();say('Your dispatch changed. Please ask again.');return;}
      places=Array.isArray(data.places)?data.places:[];
      if(!places.length){say('No verified public business match for '+intent.town+'. Try a more specific name or town.');return;}
      if(places.length===1&&places[0].exactTown===true){ await evaluatePlace(places[0],token,dwell,signature); }
      else{
        choice.replaceChildren();
        for(const [i,place] of places.entries()){
          const opt=document.createElement('option');opt.value=String(i);opt.textContent=place.name+' · '+place.address;choice.appendChild(opt);
        }
        placesBox.hidden=false;
        say(places.length===1
          ? 'I found a possible match'+(places[0].locality?' listed in '+places[0].locality:' outside the requested town')+'. Confirm the street address below, then tap Check stop timing.'
          : 'I found '+places.length+' possible locations. Verify the street address, then tap Check stop timing.');
      }
    } catch(error){if(token===generation)say((error?.message||'Lookup failed.')+' No stop or route change was made.');}
    finally{if(token===generation){submit.disabled=false;if(signature!==manifestSignature()){clearRequest();say('Your dispatch changed. Please ask again.');}}}
  }
  $('checkDispatchPlace').addEventListener('click',async()=>{
    if(!pending||submit.disabled)return;
    const {token,signature,dwell}=pending,place=places[Number(choice.value)];
    if(!place||token!==generation)return;
    if(signature!==manifestSignature()){clearRequest();say('Your dispatch changed. Please ask again.');return;}
    submit.disabled=true; placesBox.hidden=true;
    try{await evaluatePlace(place,token,dwell,signature);}
    catch(error){if(token===generation)say((error?.message||'Lookup failed.')+' No stop or route change was made.');}
    finally{if(token===generation){submit.disabled=false;if(signature!==manifestSignature()){clearRequest();say('Your dispatch changed. Please ask again.');}}}
  });
  $('closeAskDispatch').addEventListener('click', () => dialog.close());
  $('askDispatchForm').addEventListener('submit', event => {
    event.preventDefault();
    if(!submit.disabled && input.value.trim())void execute(input.value);
  });
})();
