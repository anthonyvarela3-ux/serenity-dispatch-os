(() => {
  'use strict';
  const KEY=STORE+'_pickup_reminders_v1';
  const MUTE_KEY=STORE+'_late_pickup_muted_date';
  let ledger={};
  try{const saved=JSON.parse(localStorage.getItem(KEY));if(saved&&typeof saved==='object'&&!Array.isArray(saved))ledger=saved;}catch{}
  let mutedLateDate=null;
  try{mutedLateDate=localStorage.getItem(MUTE_KEY);}catch{}
  let notice=null,lateNotice=null,lastAnnouncement='',draftView=null;
  const serviceDate=()=>state.serviceDate||localServiceDate();
  const lateMuted=()=>mutedLateDate===serviceDate();
  const warningsEnabled=()=>usesDeviceTime()&&serviceDate()===localServiceDate()&&document.visibilityState!=='hidden';
  const keyFor=t=>JSON.stringify([state.serviceDate||localServiceDate(),t.id,t.who]);
  const save=()=>{try{
    const entries=Object.entries(ledger).sort((a,b)=>(b[1]?.recordedAt||0)-(a[1]?.recordedAt||0)).slice(0,150);
    ledger=Object.fromEntries(entries);localStorage.setItem(KEY,JSON.stringify(ledger));
  }catch{}};
  function candidate(projected,now){
    if(!warningsEnabled())return null;
    if(state.trips.some(t=>!t.outcome&&t.status>=3&&t.status<6))return null;
    const driving=state.trips.filter(t=>!t.outcome&&t.status===1);
    if(driving.length!==1)return null;
    const trip=driving[0],p=projected[trip.id];
    if(unresolvedPickups().has(trip.scheduled)||!p||p.conflict||p.orderPending||!Number.isFinite(p.pickup))return null;
    const remaining=Math.ceil(p.pickup-now);
    if(remaining<0||remaining>10)return null;
    const key=keyFor(trip),record=ledger[key];
    if(record&&record.status!=='due')return null;
    return {trip,p,remaining,key,type:remaining===0?'onway':remaining<5?'nearby':'10'};
  }
  function lateCandidate(projected){
    if(!warningsEnabled()||lateMuted())return null;
    const underway=state.trips.filter(trip=>!trip.outcome&&trip.status>=3&&trip.status<6);
    if(underway.length!==1)return null;
    const trip=routeOrder().find(item=>!item.outcome&&item.status<2&&item.actual?.['Arrived at Pickup']==null);
    if(!trip)return null;
    const p=projected[trip.id],delay=plannedPickupOffset(trip,p);
    if(unresolvedPickups().has(trip.scheduled)||p?.orderPending||delay===null||delay<=0)return null;
    const key='late:'+keyFor(trip),record=ledger[key];
    if(record&&record.status!=='due')return null;
    return {trip,p,delay,key,type:'late'};
  }
  function tickLateWarning(projected){
    lateNotice=lateCandidate(projected);
    $('latePickupReminder').hidden=!lateNotice;
    const muted=lateMuted();
    $('latePickupSettingsStatus').textContent=muted?
      'Late pickup pop-ups are muted for this service day.':'Late pickup pop-ups are on.';
    $('latePickupResume').hidden=!muted;
    if(!lateNotice)return;
    const {trip,p}=lateNotice;
    const title='Next pickup projected late · '+runDisplayLabel(trip);
    if($('latePickupTitle').textContent!==title)$('latePickupTitle').textContent=title;
    $('latePickupDetail').innerHTML='Scheduled '+fmt(trip.scheduled)+' · ETA '+fmt(p.pickup)+
      (p.pickup>=1440?' (+'+Math.floor(p.pickup/1440)+'d)':'')+(p.pickupRough?' · Rough ETA':'')+
      ' '+pickupTimingBadge(trip,p);
  }
  function tick(projected=project(),now=currentTime()){
    tickLateWarning(projected);
    const next=candidate(projected,now),panel=$('pickupReminder');
    notice=next;panel.hidden=!next;
    if(!next){lastAnnouncement='';return;}
    if(!ledger[next.key]){
      ledger[next.key]={status:'due',recordedAt:Date.now(),tripId:next.trip.id};save();
    }
    const title=runDisplayLabel(next.trip)+' · '+(next.remaining===0?'Pickup ETA reached':next.remaining+' min to pickup');
    // Do not repeatedly announce the same minute or steal focus from notes.
    if(title!==lastAnnouncement){$('pickupReminderTitle').textContent=title;lastAnnouncement=title;}
    $('pickupReminderDetail').textContent='Pickup text ready to review · ETA '+fmt(next.p.pickup)+(next.p.pickupRough?' · Rough estimate':'')+'.';
    if(canShowDraft()&&!ledger[next.key].prompted)showDraft(next);
  }
  function canShowDraft(){
    return appleSmsDevice()&&$('modalRoot').hidden&&!activePointers.size&&
      !document.querySelector('dialog[open]')&&
      !document.activeElement?.matches('input, textarea, select, [contenteditable="true"]');
  }
  function handle(current,status){
    if(!current)return;
    ledger[current.key]={recordedAt:Date.now(),tripId:current.trip.id,...ledger[current.key],status,handledAt:Date.now()};save();
    if(notice?.key===current.key){notice=null;$('pickupReminder').hidden=true;}
    if(lateNotice?.key===current.key){lateNotice=null;$('latePickupReminder').hidden=true;}
  }
  function showingDraft(){
    return draftView&&!$('modalRoot').hidden&&$('pickupReminderDraft')===draftView.text;
  }
  function updateDraft(){
    const view=draftView;
    const latest=view.type==='late'?lateCandidate(project()):candidate(project(),currentTime());
    const valid=latest?.key===view.key;
    const showName=selectedTab!=='dispatch';
    const body=valid?messageFor(latest.trip,latest.type,undefined,showName,latest.delay):'';
    const contact=valid?tripContact(latest.trip):null;
    const phone=contact?.phone??null;
    const verified=contact?.verified??false;
    const changed=view.text.value!==body||view.phone!==phone||view.verified!==verified;
    view.text.value=body;
    view.phone=phone;
    view.verified=verified;
    view.eta.textContent=valid?'Estimated arrival '+fmt(latest.p.pickup)+(latest.p.pickupRough?' · Rough estimate':'')+'.':
      'This pickup text is no longer due.';
    view.recipient.textContent=valid?'To '+(showName&&(contact.name||latest.trip.riderName?.trim())||runDisplayLabel(latest.trip))+
      (phone?' · '+phone+(verified?'':' · Unverified'):' · No verified number saved'):'';
    view.number.disabled=!verified;
    view.copy.disabled=!valid;
    return {latest:valid?latest:null,changed};
  }
  function showDraft(current){
    ledger[current.key]={status:'due',recordedAt:Date.now(),tripId:current.trip.id,...ledger[current.key],prompted:true};save();
    const late=current.type==='late';
    modal(late?'Review late pickup text':'Review pickup text',
      '<p class="small" id="pickupReminderRecipient"></p><p id="pickupReminderEta"></p>'+
      '<label for="pickupReminderDraft">Message preview</label><textarea id="pickupReminderDraft" rows="5" readonly></textarea>'+
      '<p class="small muted">Use your separate phone to send this message.</p><p id="pickupReminderFeedback" role="status"></p>',
      '<button class="btn" id="pickupReminderNumber" type="button">Copy Number</button>'+
      '<button class="btn primary" id="pickupReminderCopy">Copy Message</button><button class="btn" id="closeModal">Later</button>'+
      '<button class="btn" id="pickupReminderSkip">'+(late?'Ignore This Warning':'Skip This Pickup')+'</button>');
    const view=draftView={key:current.key,type:current.type,text:$('pickupReminderDraft'),eta:$('pickupReminderEta'),
      recipient:$('pickupReminderRecipient'),number:$('pickupReminderNumber'),copy:$('pickupReminderCopy'),
      feedback:$('pickupReminderFeedback'),phone:null,verified:false};
    updateDraft();
    function ready(){
      const {latest,changed}=updateDraft();
      if(!latest||changed){
        view.feedback.textContent=latest?'The draft just updated. Review it before continuing.':view.eta.textContent;
        return null;
      }
      return latest;
    }
    view.number.onclick=async()=>{
      if(!ready()||!view.verified)return;
      const copied=await copyMessageText(view.phone);
      view.feedback.textContent=copied?'Number copied.':'Select and copy the recipient number above.';
    };
    view.copy.onclick=async()=>{
      const latest=ready();if(!latest)return;
      const copied=await copyMessageText(view.text.value);
      view.feedback.textContent=copied?'Message copied.':'Select and copy the message from the preview.';
      if(copied)handle(latest,'reviewed');
    };
    $('pickupReminderSkip').onclick=()=>{
      handle(current,'dismissed');closeModal();
    };
  }
  $('pickupReminderReview').onclick=()=>{
    const current=candidate(project(),currentTime());
    if(current)showDraft(current);else tick();
  };
  $('pickupReminderDismiss').onclick=()=>handle(notice,'dismissed');
  $('latePickupReview').onclick=()=>{
    const current=lateCandidate(project());
    if(current&&$('modalRoot').hidden&&!document.querySelector('dialog[open]'))showDraft(current);
    else tick();
  };
  $('latePickupDismiss').onclick=()=>handle(lateNotice,'dismissed');
  $('latePickupMute').onclick=()=>{
    mutedLateDate=serviceDate();
    try{localStorage.setItem(MUTE_KEY,mutedLateDate);}catch{}
    tick();toast('Late pickup pop-ups muted for this service day.');
  };
  $('latePickupResume').onclick=()=>{
    mutedLateDate=null;
    try{localStorage.removeItem(MUTE_KEY);}catch{}
    tick();toast('Late pickup pop-ups resumed.');
  };
  pickupReminderController={tick,refreshOpenDraft(){if(showingDraft()&&!draftView.handled)updateDraft();},
    offerDraft(){if(canShowDraft()&&state.trips.some(t=>!t.outcome&&t.status===1))tick();},prepared(trip,type){
    if(!trip||type!=='10'||trip.status!==1||trip.outcome||previewingServiceDay()||(state.serviceDate&&state.serviceDate!==localServiceDate()))return;
    const key=keyFor(trip);
    ledger[key]={status:'reviewed',tripId:trip.id,recordedAt:Date.now(),handledAt:Date.now()};save();
    if(notice?.key===key){notice=null;$('pickupReminder').hidden=true;}
  }};
  function checkVisibleReminder(){
    if(document.visibilityState!=='hidden')tick();
  }
  document.addEventListener('visibilitychange',checkVisibleReminder);
  window.addEventListener('pageshow',checkVisibleReminder);
  tick();
})();

