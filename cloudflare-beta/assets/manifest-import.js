(() => {
  'use strict';
  const M=ManifestImport;
  let mode='merge',job=null,libraryPromise=null,draft=[],sourceText='',sourceDate='',importedHistory=[];
  const historyKey=STORE+'_completed_route_history';
  const priorDayKey=STORE+'_before_manifest';

  function savedObject(key){
    try{return JSON.parse(localStorage.getItem(key));}catch{return null;}
  }
  function historyRecords(){
    const saved=savedObject(historyKey);
    return [...(Array.isArray(saved)?saved.filter(record=>typeof record?.serviceDate==='string'):[]),
      ...M.completedRoutes(savedObject(priorDayKey)?.data),...M.completedRoutes(state),...importedHistory,
      ...(contactRoster?.savedRoutes?.()??[])];
  }
  function saveHistory(records){
    const byRoute=new Map();
    for(const item of records){
      if(item.evidence==='manifest')continue;
      const key=JSON.stringify([item.riderReference,item.riderName,item.scheduled,item.scheduledDrop,item.pickupArea,item.dropArea]);
      if(!byRoute.has(key)||byRoute.get(key).serviceDate<item.serviceDate)byRoute.set(key,item);
    }
    if(!byRoute.size)return true;
    const recent=[...byRoute.values()].sort((a,b)=>b.serviceDate.localeCompare(a.serviceDate)).slice(0,500);
    try{localStorage.setItem(historyKey,JSON.stringify(recent));return true;}catch{return false;}
  }
  const existingDay=()=>mode==='merge'||mode==='add';
  function reviewDate(){
    return existingDay()?(state.serviceDate||localServiceDate()):(sourceDate||localServiceDate());
  }
  function matchesSavedDay(date){
    return !!date&&date===state.serviceDate&&state.trips.some(trip=>trip.riderName);
  }
  function findHistoricalStop(row,serviceDate,records){
    const riderReference=row.riderReference||contactRoster?.routeIdentity?.(row);
    return M.historicalDrop({...row,riderReference},serviceDate,records);
  }
  function fillHistoricalStops(){
    const records=historyRecords(),date=reviewDate();
    for(const row of draft){
      if(row._overlap||row._ocrConflicts)continue;
      const candidate=row._preparedHistory?{...row,dropArea:''}:row;
      const match=findHistoricalStop(candidate,date,records);
      if(!match)continue;
      if(match.conflict){
        row._historyConflict=true;
        if(row._preparedHistory)row.dropArea='';
        continue;
      }
      if(row.dropArea&&row.dropArea!==match.dropArea)continue;
      row._historicalDrop=match;
      row.dropArea=match.dropArea;
      if(!row.kind&&match.kind==='Return')row.kind='Return';
    }
  }
  const timeValue=m=>Number.isInteger(m)?String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0'):'';
  const fromTime=value=>/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)?+value.slice(0,2)*60+ +value.slice(3):null;
  const datePlusOne=()=>{const d=new Date(localServiceDate()+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+1);return d.toISOString().slice(0,10);};
  function library(){
    if(window.Tesseract)return Promise.resolve(window.Tesseract);
    if(libraryPromise)return libraryPromise;
    libraryPromise=new Promise((resolve,reject)=>{
      const script=document.createElement('script');
      script.src='https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/tesseract.min.js';
      script.integrity='sha384-r1ru3tcf6FhnCFR4B7pIFG+BhFF9LlFtz/P1y4pblWn3AGs9y3lBx5SKLNf4+rED';
      script.crossOrigin='anonymous';
      const timer=setTimeout(()=>{script.remove();libraryPromise=null;reject(Error('OCR download timed out. Check your connection and try again.'));},45000);
      script.onload=()=>{clearTimeout(timer);resolve(window.Tesseract);};
      script.onerror=()=>{clearTimeout(timer);script.remove();libraryPromise=null;reject(Error('OCR could not load. Check your connection, or use a JSON file.'));};
      document.head.appendChild(script);
    });
    return libraryPromise;
  }
  function releaseWorker(worker){
    if(worker)void Promise.resolve().then(()=>worker.terminate()).catch(()=>{});
  }
  function stop(){
    const token=job;if(!token)return;
    job=null;token.cancelled=true;token.interrupt?.('Manifest upload canceled.');
    releaseWorker(token.worker);token.worker=null;
  }
  async function readStep(token,task,timeout,message){
    let timer;
    try{
      return await new Promise((resolve,reject)=>{
        token.interrupt=reason=>reject(Error(reason));
        timer=setTimeout(()=>token.interrupt(message),timeout);
        Promise.resolve().then(()=>{if(!token.cancelled)return task();}).then(resolve,reject);
      });
    }finally{clearTimeout(timer);token.interrupt=null;}
  }
  function isScreenshot(file){
    const type=String(file.type||'').toLowerCase();
    return ['image/png','image/jpeg','image/webp'].includes(type)||
      ((!type||type==='application/octet-stream')&&/\.(png|jpe?g|webp)$/i.test(file.name));
  }
  $('modalRoot').addEventListener('click',event=>{
    if(event.target.id==='closeModal'||event.target.id==='cancelManifestOCR'||event.target.classList.contains('modalshade'))stop();
  });
  function open(nextMode){
    stop();mode=nextMode;draft=[];sourceText='';sourceDate='';importedHistory=[];
    modal(mode==='add'?'Add One Run':mode==='merge'?'Change Existing Manifest':'Upload New Manifest',
      '<p>'+(mode==='add'?'Add exactly one assignment to the saved day. Existing runs and progress stay intact.':mode==='merge'?'Add or revise today’s remaining runs. Existing runs and all recorded progress stay saved.':'Upload a manifest. If it matches the saved service date, review the changes to keep saved runs and verified numbers.')+'</p>'+
      (mode==='add'?'<button class="btn primary" type="button" id="manualOneRun">Enter Run Manually</button><p>Or choose a screenshot or JSON containing one run.</p>':'')+
      '<p class="small muted">'+(mode==='add'?'Screenshot text is read on this device. Review the new assignment before saving.':'Choose one or more RoutingBox screenshots, or an ADS JSON file. Screenshot text is read on this device. Complete new manifests load automatically. Check the review if a run needs attention.')+'</p>'+
      '<label for="manifestFiles">Choose screenshots or JSON</label><input class="manifest-file-picker" id="manifestFiles" type="file" accept="image/png,image/jpeg,image/webp,application/json,.png,.jpg,.jpeg,.webp,.json" multiple>',
      '<button class="btn" id="closeModal">Cancel</button>');
    $('manifestFiles').onchange=readFiles;
    if($('manualOneRun'))$('manualOneRun').onclick=()=>{draft=[{riderName:'',scheduled:null,scheduledDrop:null,pickupArea:'',dropArea:'',kind:'Outbound'}];review([]);};
  }
  function errorView(message){
    modal('Manifest not changed','<p role="alert">'+esc(message)+'</p><p>Your saved day has not been changed.</p>',
      '<button class="btn primary" id="retryManifest">'+(mode==='add'?'Try Again':'Choose another file')+'</button><button class="btn" id="closeModal">Close</button>');
    $('retryManifest').onclick=()=>open(mode);
  }
  async function readFiles(event){
    const files=Array.from(event.target.files||[]);event.target.value='';if(!files.length)return;
    stop();
    const token={cancelled:false,worker:null,interrupt:null};job=token;
    try{
      if(files.length>4||files.some(f=>f.size>20*1024*1024))throw Error('Choose at most four screenshots, each smaller than 20 MB.');
      const jsonFiles=files.filter(f=>/\.json$/i.test(f.name)||f.type==='application/json');
      if(jsonFiles.length&&files.length!==1)throw Error('Choose a JSON file by itself, or choose screenshots together.');
      if(!jsonFiles.length&&files.some(f=>!isScreenshot(f)))throw Error('Use PNG, JPEG, or WebP screenshots, or a ADS JSON file.');
      if(contactRoster?.prepareForImport?.()===false)throw Error('The saved contacts could not be updated. Your current manifest is unchanged. Check the roster in Settings first.');
      modal(jsonFiles.length?'Reading manifest file':'Reading manifest screenshots',
        '<p id="manifestOCRProgress" role="status">'+(jsonFiles.length?'Reading saved manifest…':'Loading OCR… The first use may take a little longer.')+'</p><p class="small muted">ADS checks the schedule and fills in saved customer details.</p>',
        '<button class="btn" id="cancelManifestOCR">Cancel</button>');
      $('cancelManifestOCR').onclick=()=>{stop();closeModal();};
      if(jsonFiles.length){
        const text=await readStep(token,()=>files[0].text(),15000,'The file took too long to open. Save it to your device and try again.');
        if(token.cancelled)return;
        let obj;
        try{obj=JSON.parse(text);}catch{throw Error('Choose a ADS manifest JSON backup.');}
        if(obj?.format!=='serenity-001'||!Array.isArray(obj.data?.trips)||obj.data.trips.length>100)throw Error('Choose a ADS manifest JSON backup.');
        draft=M.deduplicate(obj.data.trips.map(t=>({riderName:M.cleanRiderName(t.riderName||t.who||''),who:M.cleanRiderName(t.who||''),scheduled:t.scheduled,
          riderReference:validRiderReference(t.riderReference)?t.riderReference:'',
          manifestPhone:messagePhone(t.manifestPhone||t.phone),notes:typeof t.notes==='string'?t.notes.slice(0,2000):'',
          scheduledDrop:t.scheduledDrop??null,pickupArea:String(t.pickupArea||''),dropArea:String(t.dropArea||''),
          _preparedHistory:t.dropAreaSource==='completed-run',kind:t.kind,pickupNotice:t.pickupNotice||(t.dialysisReturn===true?'dialysis':'auto'),dialysisReturn:t.dialysisReturn===true,driveMiles:Number.isFinite(t.driveMiles)?t.driveMiles:null,driveMilesEstimated:!!t.driveMilesEstimated})));
        importedHistory=Array.isArray(obj.data.completedRunHistory)?
          obj.data.completedRunHistory.slice(0,20).flatMap(M.completedRoutes):[];
        sourceDate=obj.data.serviceDate||'';
        if(mode==='add'&&(draft.length!==1||(sourceDate&&sourceDate!==reviewDate())))throw Error('Choose one run for the saved service date, or enter it manually.');
        if(mode!=='add'&&obj.localContactSheet!==undefined){
          if(!contactRoster)throw Error('The contact roster could not load. Refresh ADS and try again.');
          contactRoster.loadSheet(obj.localContactSheet,true);
          const historySaved=saveHistory(historyRecords());
          if(mode==='new'&&matchesSavedDay(sourceDate)){
            job=null;
            selectedTab='dispatch';rosterFilter='All';
            let summary;
            change('Fill saved customer details for '+sourceDate,()=>{summary=contactRoster.fillRuns(state.trips,sourceDate);});
            closeModal();
            toast(summary+(historySaved?'':' · Completed-run history could not be saved'));
            return;
          }
        }
        fillHistoricalStops();job=null;reviewOrApply([],true);return;
      }
      const T=await readStep(token,library,50000,'OCR download timed out. Check your connection and try again.');
      if(token.cancelled)return;
      if(!T?.createWorker)throw Error('OCR could not load. Reload the page and try again.');
      let index=0;
      const ocrError='The screenshot reader stopped. Try again with one screenshot saved on this device.';
      await readStep(token,async()=>{
        const worker=await T.createWorker('eng',1,{
          workerPath:'https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/worker.min.js',
          corePath:'https://cdn.jsdelivr.net/npm/tesseract.js-core@6.0.0',
          errorHandler:()=>token.interrupt?.(ocrError),
          logger:progress=>{if(!token.cancelled&&$('manifestOCRProgress'))$('manifestOCRProgress').textContent='Screenshot '+(index+1)+' of '+files.length+' · '+String(progress.status||'Reading')+(Number.isFinite(progress.progress)?' · '+Math.round(progress.progress*100)+'%':'');}
        });
        if(token.cancelled)releaseWorker(worker);
        else token.worker=worker;
      },60000,'The screenshot reader took too long to start. Check your connection and try again.');
      if(token.cancelled)return;
      await readStep(token,()=>token.worker.setParameters({preserve_interword_spaces:'1'}),15000,ocrError);
      const texts=[];
      for(index=0;index<files.length;index++){
        if(token.cancelled)return;
        const result=await readStep(token,()=>token.worker.recognize(files[index]),60000,'Screenshot '+(index+1)+' took too long to read. Try a smaller or clearer screenshot.');
        texts.push(result.data.text);
      }
      if(token.cancelled)return;
      releaseWorker(token.worker);token.worker=null;
      sourceText=texts.join('\n--- Next screenshot ---\n');
      sourceDate=/\bTomorrow\b/i.test(sourceText)?datePlusOne():localServiceDate();
      job=null;readScreenshotText(true);
    }catch(error){if(token.cancelled)return;stop();errorView(error.message||'The manifest could not be read. Try again with one file.');}
  }
  function readScreenshotText(fromUpload=false){
    const pages=sourceText.split(/^--- Next screenshot ---$/m).map(M.parse);
    const rows=pages.flatMap((page,index)=>page.rows.map(row=>({...row,_screenshot:index})));
    draft=M.combineScreenshotRows(rows);
    const warnings=pages.filter(page=>!page.rows.length).flatMap(page=>page.warnings);
    const removed=rows.length-draft.length;
    if(removed)warnings.unshift(removed+' repeated screenshot '+(removed===1?'row was':'rows were')+' combined. '+draft.length+' unique runs remain.');
    for(const [index,row] of draft.entries()){
      const suspected=draft.slice(0,index).some(previous=>M.possibleDuplicate(previous,row,{ocrOverlap:previous._screenshot!==row._screenshot}));
      if(suspected)row._overlap=true;
      if(!row.kind&&draft.slice(0,index).some(previous=>M.isReturn(previous,row)))row.kind='Return';
    }
    fillHistoricalStops();
    reviewOrApply(warnings,fromUpload&&/\bASSIGNED\s+(?:Tomorrow|Today)\b/i.test(sourceText));
  }
  function reviewOrApply(warnings,dateSupplied){
    if(mode==='add'&&draft.length>1){errorView('This file contains more than one run. Choose a screenshot of just the new run, or use Enter Run Manually.');return;}
    if(mode==='add'&&dateSupplied&&sourceDate&&sourceDate!==reviewDate()){errorView('This file is for a different service date. The saved day has not changed.');return;}
    const sameDay=matchesSavedDay(sourceDate);
    if(mode==='new'&&dateSupplied&&sameDay)mode='merge';
    const currentDayInUse=state.shift?.start!=null&&state.shift.end==null||
      state.trips.some(trip=>!trip.outcome&&trip.status>0&&trip.status<6)||
      sameDay;
    const ready=contactRoster&&mode==='new'&&dateSupplied&&!currentDayInUse&&!warnings.length&&
      /^\d{4}-\d{2}-\d{2}$/.test(sourceDate)&&sourceDate>=localServiceDate()&&draft.length&&
      draft.every(row=>!row._overlap&&!row._ocrConflicts&&!row._historyConflict&&row._historicalDrop?.evidence!=='manifest'&&!M.validate(row).length);
    review(warnings);
    if(ready)apply(warnings);
  }
  function field(id,label,value,type='text'){
    return '<div class="field"><label for="'+id+'">'+label+'</label><input id="'+id+'" type="'+type+'" value="'+esc(value)+'" autocomplete="off"></div>';
  }
  function review(warnings=[]){
    if(!draft.length)draft=[{riderName:'',scheduled:null,scheduledDrop:null,pickupArea:'',dropArea:'',kind:'Outbound'}];
    const suggestionRows=draft.map(row=>row._overlap||row._ocrConflicts?{}:row);
    const suggestions=mode==='new'&&sourceText?suggestionRows.map((_,i)=>M.suggestReturnRider(suggestionRows,i)):[];
    const rows=draft.map((row,i)=>{
      const suggested=suggestions[i];
      const match=mode==='merge'?M.match(row,state.trips):{reason:mode==='add'?'New assignment':'New day run'};
      row.pickupNotice=row.pickupNotice??(row.dialysisReturn===true?'dialysis':match.id?(state.trips.find(t=>t.id===match.id)?.pickupNotice||(state.trips.find(t=>t.id===match.id)?.dialysisReturn===true?'dialysis':'auto')):'auto');
      row.kind=row.kind||(match.id?state.trips.find(t=>t.id===match.id)?.kind:null)||'Outbound';
      const options=mode==='add'?'<option value="new">Add new run</option>':mode==='merge'?'<option value="">Choose existing run or Add new run</option><option value="new">Add new run</option>'+state.trips.map(t=>'<option value="'+esc(t.id)+'">'+esc(t.id+' · '+t.who+' · '+fmt(t.scheduled)+(M.locked(t)?' · Keep saved progress':''))+'</option>').join(''):(row._overlap?'<option value="">Review possible duplicate</option>':'')+'<option value="new">Include in new day</option>';
      const selected=row._overlap?'':mode==='merge'?(match.id||(match.ambiguous?'':'new')):'new';row._target=row._target??selected;
      return '<section class="manifest-review-row"><div class="section-heading"><h4>Run '+(i+1)+'</h4><span class="small muted">'+esc(row._overlap?'Possible duplicate · compare with the earlier row and choose Include or Skip':match.locked?'Already started or closed · saved run will be kept':match.reason)+'</span></div>'+
        (row._overlap?'<button class="btn" type="button" id="mrDelete'+i+'">Delete Run</button>':'')+
        Object.entries(row._ocrConflicts??{}).map(([field,alternate])=>
          '<p class="notice">Check '+esc(field)+'. The other screenshot was read as '+esc(alternate)+'.</p>').join('')+
        '<div class="field"'+(mode==='add'?' hidden':'')+'><label for="mrTarget'+i+'">How to apply</label><select id="mrTarget'+i+'">'+options+(mode==='add'?'':'<option value="skip">Skip this screenshot row</option>')+'</select></div>'+
        '<div class="two">'+field('mrName'+i,'Rider name',row.riderName||row.who||'')+field('mrPickup'+i,'Scheduled pickup',timeValue(row.scheduled),'time')+
        field('mrDrop'+i,'Scheduled drop-off (optional)',timeValue(row.scheduledDrop),'time')+
        '<div class="field"><label for="mrKind'+i+'">Leg</label><select id="mrKind'+i+'"><option>Outbound</option><option>Return</option></select></div></div>'+
        (suggested?'<div class="notice" id="mrSuggestion'+i+'"><p>The '+esc(fmt(suggested.scheduled))+
          ' ride reverses these stops. Confirm it’s the same rider to fill in the name and mark the later ride as Return.</p>'+
          '<button type="button" class="btn" id="mrConfirm'+i+'">Confirm '+esc(suggested.name)+'</button></div>':
          !row.riderName&&!row.who?'<p class="notice">Rider name needed for this run.</p>':'')+
        '<p id="mrContact'+i+'" class="small muted" hidden></p>'+
        '<div class="field"><label for="mrNotice'+i+'">Pickup reminder - information only</label><select id="mrNotice'+i+'">'+pickupNoticeOptions()+'</select></div>'+
        field('mrFrom'+i,'Pickup address',row.pickupArea)+field('mrTo'+i,'Drop-off address',row.dropArea)+
        (row._historicalDrop?'<p class="notice" id="mrDropHistory'+i+'">'+
          (row._historicalDrop.evidence==='manifest'?'Filled from the saved manifest on ':'Filled from the completed run on ')+
          esc(dispatchDateFormatter.format(new Date(row._historicalDrop.serviceDate+'T00:00:00Z')))+
          '. Review this address with the rest of the run.</p>':'')+
        (row._recoveredStops?'<p class="notice">Both addresses were recovered from the screenshot. Check the stops'+
          (row.scheduledDrop===null?' and add a drop-off time if available.':' and drop-off time.')+'</p>':'')+
        (M.validate(row).includes('drop-off address')?'<p class="notice" id="mrDropIssue'+i+'">'+
          (row._historyConflict?'Earlier runs have different saved drop-offs. Confirm this run’s destination.':
            'Drop-off address needed. Enter it here, or re-upload with a screenshot that shows the full run.')+'</p>':'')+'</section>';
    }).join('');
    modal(mode==='add'?'Review Added Run':mode==='merge'?'Review Manifest Changes':'Review New Manifest',
      '<div class="actions"><button class="btn primary" type="button" id="acceptManifestTop">'+(mode==='add'?'Add One Run':'Accept Runs')+'</button>'+
      (draft.some(row=>row._overlap)?'<button class="btn" type="button" id="skipManifestDuplicates">Delete All Duplicates</button>':'')+
      '</div><p id="manifestRideCount" role="status"></p><p id="manifestContactCoverage" role="status" class="notice"></p><p id="manifestDuplicateResult" role="status"></p><p id="manifestApplyError" role="alert"></p>'+
      (mode==='merge'&&M.canReplaceUnstarted(state,localServiceDate())?'<div class="notice"><p>Already imported an incorrect future manifest? Review all rows, then replace that unstarted day. Only use this when every run is shown in the screenshots.</p><button class="btn" type="button" id="replaceUnstartedManifest">Replace Unstarted Manifest</button></div>':'')+
      '<p>'+(mode==='add'?'This adds one pending assignment. Existing runs, timestamps and shift remain unchanged. ADS recalculates the remaining schedule after saving.':mode==='merge'?'Runs left out of the upload stay on the manifest. Saved phone numbers, notes and recorded progress stay with their runs.':'Confirm the service date. Uploads for the same date are reviewed as changes to the saved manifest.')+'</p>'+
      '<div class="field"><label for="manifestServiceDate">Service date</label><input id="manifestServiceDate" type="date" value="'+esc(reviewDate())+'" '+(existingDay()?'readonly':'')+'></div>'+
      (mode==='merge'&&sourceDate&&sourceDate!==(state.serviceDate||localServiceDate())?'<p class="notice">The source date differs from this saved day. Check that you chose the correct screenshot.</p>':'')+
      warnings.map(w=>'<p class="notice">'+esc(w)+'</p>').join('')+
      '<div id="manifestReviewRows">'+rows+'</div>'+
      '<p class="small muted">Review every included row. OCR can misread digits, apartment numbers and names.</p>'+
      (sourceText?'<details><summary>Recognized text · edit if needed</summary><label class="sr-only" for="manifestRawText">Recognized text</label><textarea id="manifestRawText" rows="10">'+esc(sourceText)+'</textarea><button class="btn" id="manifestReparse">Re-read corrected text</button></details>':'')+
      '',
      '<button class="btn primary" id="applyManifest">'+(mode==='add'?'Add One Run':mode==='merge'?'Apply Manifest Changes':'Start New Day')+'</button><button class="btn" id="closeModal">Cancel</button>');
    function contactRow(row,index){
      const name=M.cleanRiderName($('mrName'+index).value);
      const sameAs=value=>M.cleanRiderName(value).toLowerCase()===name.toLowerCase();
      const riderReference=sameAs(row.riderName||row.who)?row.riderReference:undefined;
      const existing=state.trips.find(t=>t.id===$('mrTarget'+index).value);
      return existing&&sameAs(existing.riderName||existing.who)?{...existing,riderName:name}:{riderName:name,riderReference};
    }
    function showContact(row,index){
      const hint=$('mrTarget'+index).value==='skip'?'':contactRoster?.hint(contactRow(row,index))??'';
      const message=$('mrContact'+index);
      message.textContent=hint;
      message.hidden=!hint;
    }
    draft.forEach((row,i)=>{$('mrNotice'+i).value=row.pickupNotice;$('mrTarget'+i).value=row._target;$('mrKind'+i).value=row.kind==='Return'?'Return':'Outbound';});
    suggestions.forEach((suggested,i)=>{
      if(!suggested)return;
      $('mrConfirm'+i).onclick=()=>{
        const current=suggestionRows.map((row,index)=>!Number.isInteger(row.scheduled)||$('mrTarget'+index).value!=='new'?{}:{
          riderName:M.cleanRiderName($('mrName'+index).value),scheduled:fromTime($('mrPickup'+index).value),
          pickupArea:$('mrFrom'+index).value,dropArea:$('mrTo'+index).value,
        });
        const checked=M.suggestReturnRider(current,i);
        if(checked?.index!==suggested.index||checked.name!==suggested.name){
          $('mrSuggestion'+i).textContent='The matching ride changed. Verify the rider name.';
          return;
        }
        $('mrName'+i).value=checked.name;
        $('mrKind'+checked.index).value='Return';
        $('mrSuggestion'+i).textContent='Rider confirmed. The '+fmt(checked.scheduled)+' ride is marked Return.';
        showContact(draft[i],i);
        $('mrName'+i).focus();
        $('manifestApplyError').textContent='';
      };
    });
    function updateRideCount(){
      const targets=draft.map((_,index)=>$('mrTarget'+index).value);
      const included=targets.filter(target=>target&&target!=='skip').length;
      const pending=targets.filter(target=>!target).length;
      const skipped=targets.filter(target=>target==='skip').length;
      $('manifestRideCount').textContent=(mode==='add'?'New runs selected: ':mode==='merge'?'Rides selected for update: ':'Total rides selected: ')+included+
        (pending?' · '+pending+' to review':'')+(skipped?' · '+skipped+' skipped':'')+
        (existingDay()?' · '+state.trips.length+' rides already saved':'');
      if($('manifestContactCoverage')&&contactRoster?.coverageText){
        const includedRows=draft.flatMap((row,index)=>{
          if(targets[index]==='skip')return [];
          return [contactRow(row,index)];
        });
        $('manifestContactCoverage').textContent='Contact check before saving: '+contactRoster.coverageText(includedRows);
      }
    }
    draft.forEach((row,index)=>{
      const target=$('mrTarget'+index);
      const button=$('mrDelete'+index);
      function updateRow(){
        if(button)button.textContent=target.value==='skip'?'Restore Run':'Delete Run';
        showContact(row,index);
        updateRideCount();
      }
      target.onchange=updateRow;
      $('mrName'+index).oninput=()=>{showContact(row,index);updateRideCount();};
      const drop=$('mrTo'+index),notice=$('mrDropHistory'+index),issue=$('mrDropIssue'+index);
      if(notice||issue)drop.oninput=()=>{
        if(notice)notice.hidden=drop.value.trim()!==row._historicalDrop.dropArea;
        if(issue)issue.hidden=drop.value.trim().length>=5;
      };
      if(button)button.onclick=()=>{
        if(target.value==='skip')target.value=row._beforeDelete??'';
        else {row._beforeDelete=target.value;target.value='skip';}
        $('manifestApplyError').textContent='';
        $('manifestDuplicateResult').textContent='';
        updateRow();
      };
      updateRow();
    });
    if($('manifestReparse'))$('manifestReparse').onclick=()=>{sourceText=$('manifestRawText').value;readScreenshotText();};
    $('applyManifest').onclick=()=>apply(warnings);
    $('acceptManifestTop').onclick=()=>apply(warnings);
    if($('replaceUnstartedManifest'))$('replaceUnstartedManifest').onclick=()=>apply(warnings,true);
    const deleteDuplicates=$('skipManifestDuplicates');
    if(deleteDuplicates)deleteDuplicates.onclick=()=>{
      let skipped=0;
      draft.forEach((row,index)=>{
        const target=$('mrTarget'+index);
        if(row._overlap&&target.value!=='skip'){
          row._beforeDelete=target.value;
          target.value='skip';
          target.onchange();
          skipped++;
        }
      });
      $('manifestApplyError').textContent='';
      $('manifestDuplicateResult').textContent=skipped
        ?skipped+' possible duplicate '+(skipped===1?'row':'rows')+' marked Skip. Accept Runs to save.'
        :'All possible duplicates are already marked Skip.';
    };
  }
  function backup(){
    const snapshot=deep(state);snapshot.events=snapshot.events.map(({restore,...event})=>event);
    localStorage.setItem(priorDayKey,JSON.stringify({format:'serenity-001',data:snapshot}));
  }
  function apply(warnings,replace=false){
    try{
      const serviceDate=$('manifestServiceDate').value;
      if(!/^\d{4}-\d{2}-\d{2}$/.test(serviceDate))throw Error('Choose a service date.');
      if(existingDay()&&serviceDate!==(state.serviceDate||localServiceDate()))throw Error('Changes must use the current saved service date.');
      if(replace&&(mode!=='merge'||serviceDate!==state.serviceDate||!M.canReplaceUnstarted(state,localServiceDate())))throw Error('This manifest is no longer eligible for replacement.');
      const records=draft.some(row=>row._historicalDrop)?historyRecords():[];
      const entries=draft.map((saved,i)=>{
        const riderName=M.cleanRiderName($('mrName'+i).value);
        const contactUnchanged=riderName===M.cleanRiderName(saved.riderName||saved.who||'');
        let target=$('mrTarget'+i).value;
        if(replace&&target!=='skip'&&!saved._overlap)target='new';
        const row={riderName,who:riderName.split(/\s+/)[0],
          riderReference:contactUnchanged?saved.riderReference:undefined,
          manifestPhone:contactUnchanged?saved.manifestPhone:undefined,notes:contactUnchanged?saved.notes:undefined,
          scheduled:fromTime($('mrPickup'+i).value),scheduledDrop:fromTime($('mrDrop'+i).value),
          pickupArea:$('mrFrom'+i).value.trim(),dropArea:$('mrTo'+i).value.trim(),kind:$('mrKind'+i).value,pickupNotice:$('mrNotice'+i).value,dialysisReturn:$('mrNotice'+i).value==='dialysis',driveMiles:saved.driveMiles??null,driveMilesEstimated:!!saved.driveMilesEstimated};
        if(target!=='skip'&&saved._historicalDrop?.dropArea===row.dropArea){
          const match=findHistoricalStop({...row,dropArea:''},serviceDate,records);
          if(match?.dropArea!==row.dropArea){
            $('mrTo'+i).value='';
            $('mrDropHistory'+i).hidden=true;
            $('mrTo'+i).focus();
            throw Error('Run '+(i+1)+' changed. Confirm its drop-off before saving.');
          }
        }
        return {target,row};
      });
      const unresolved=entries.findIndex(entry=>!entry.target);
      if(unresolved>=0){
        $('mrTarget'+unresolved).focus();
        throw Error('Run '+(unresolved+1)+' needs a decision. Choose Include or Skip for each possible duplicate.');
      }
      if(!entries.some(e=>e.target!=='skip'))throw Error('Include at least one run.');
      if(mode==='add'&&(entries.length!==1||entries[0].target!=='new'||replace))throw Error('Add One Run accepts exactly one new run.');
      for(const [index,entry] of entries.entries()){
        if(entry.target==='skip')continue;
        const errors=M.validate(entry.row);
        if(!errors.length)continue;
        const message='Run '+(index+1)+' needs a valid '+errors.join(', ')+' before you can save.';
        $('manifestApplyError').textContent=message;
        const fieldId={'rider name':'mrName','pickup time':'mrPickup','drop-off time':'mrDrop',
          'pickup address':'mrFrom','drop-off address':'mrTo','pickup reminder':'mrNotice'}[errors[0]];
        const field=fieldId?$(fieldId+index):null;
        if(field){
          field.setAttribute('aria-invalid','true');
          field.scrollIntoView?.({block:'center'});
          field.focus();
        }else $('manifestApplyError').scrollIntoView?.({block:'nearest'});
        toast(message);
        return;
      }
      if(mode==='new'&&matchesSavedDay(serviceDate)){
        mode='merge';
        sourceDate=serviceDate;
        draft.forEach((saved,i)=>{
          const {row,target}=entries[i];
          Object.assign(saved,row,{_target:target==='skip'?'skip':undefined});
        });
        review(warnings);
        return;
      }
      const clock=currentTime();
      let result;
      if(replace){
        const count=entries.filter(entry=>entry.target!=='skip').length;
        if(!confirm('Replace the unstarted '+serviceDate+' manifest ('+state.trips.length+' saved runs) with these '+count+' reviewed runs? Existing daily progress must be empty. Undo restores the prior manifest.'))return;
        result=M.replaceUnstarted(state,entries,clock,localServiceDate());
      }
      else if(existingDay())result=M.merge(state,entries,clock);
      else{
        const fresh={...seed(),serviceDate,settings:deep(state.settings),trips:[],events:[],seq:0,tripSeq:0,selected:null,shift:{start:null,end:null},checkpoints:{},clockMode:state.clockMode||'device',clock:420,forecastClock:420};
        result=M.merge(fresh,entries.map(e=>({...e,target:e.target==='skip'?'skip':'new'})),clock);
        result.day.selected=result.day.trips[0]?.id??null;
      }
      if(mode==='add'&&result.changes.added.length!==1)throw Error('This assignment is already on the manifest or in the office-cancellation history. No run was added.');
      if(mode==='add'){
        const row=entries[0].row;
        if(state.trips.some(t=>M.possibleDuplicate(t,row))&&!confirm('A run for this rider at the same pickup time already exists. Check whether this is a separate assignment. Add anyway?'))return;
        const overlaps=state.trips.filter(t=>!t.outcome&&t.status<6&&Number.isFinite(t.scheduled)&&(t.scheduled===row.scheduled||(Number.isFinite(t.scheduledDrop)&&row.scheduled>=t.scheduled&&row.scheduled<t.scheduledDrop)||(Number.isFinite(row.scheduledDrop)&&t.scheduled>=row.scheduled&&t.scheduled<row.scheduledDrop)));
        if(overlaps.length&&!confirm('This pickup overlaps scheduled ride(s) '+overlaps.map(t=>t.id).join(', ')+'. Travel time may add further delay. Add the assignment anyway?'))return;
      }
      const previousHistory=mode==='new'?historyRecords():null;
      backup();
      const historySaved=!previousHistory||saveHistory(previousHistory);
      const summary=result.changes.added.length+' added · '+result.changes.updated.length+' updated';
      if(contactRoster?.prepareForImport?.()===false)throw Error('Contacts could not be saved. The manifest has not changed. Check Settings and try again.');
      const contactSummary=contactRoster?.fillRuns(result.day.trips,serviceDate);
      selectedTab='dispatch';rosterFilter='All';
      change((replace?'Replace unstarted manifest '+serviceDate:mode==='add'?'Add one run':mode==='merge'?'Merge manifest changes':'Start manifest '+serviceDate)+' · '+summary,()=>{state=loadRouteScenario(result.day);state.clock=currentTime();state.forecastClock=state.clock;});
      closeModal();
      manifestDemoBridge?.(state,mode==='add'?'merge':mode);
      routingProvider?.manifestChanged?.(true);
      toast((contactSummary||summary)+(historySaved?' · Undo restores the previous manifest':' · Completed-run history could not be saved'));
      if(mode==='new'||replace)contactRoster?.promptPhoneCheck(true);
    }catch(error){
      const message=$('manifestApplyError');
      if(!message){toast('Manifest saved. Traffic or display could not refresh.');return;}
      message.textContent=error.message||'Could not apply the manifest.';
      if(!document.activeElement?.id?.startsWith('mrTarget'))message.scrollIntoView?.({block:'nearest'});
    }
  }
  $('uploadNewManifest').onclick=()=>open('new');
  $('changeManifest').onclick=()=>open('merge');
  $('addOneRun').onclick=()=>open('add');
})();
