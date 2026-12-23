const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
(async()=>{
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
try{
const page=await browser.newPage({viewport:{width:1180,height:820},isMobile:true,hasTouch:true});
const errors=[];
page.on('pageerror',e=>errors.push(e.message));
await page.route('**/*',async route=>{
  const url=new URL(route.request().url());
  if(url.hostname!=='ads-test.invalid')return route.abort();
  const file=path.join(process.cwd(),'assets',url.pathname==='/'?'index.html':url.pathname.slice(1));
  if(!file.startsWith(path.join(process.cwd(),'assets')+'/')||!fs.existsSync(file))return route.fulfill({status:503,contentType:'application/json',body:'{}'});
  const mime=file.endsWith('.js')?'application/javascript':file.endsWith('.html')?'text/html':'text/plain';
  await route.fulfill({status:200,contentType:mime,body:fs.readFileSync(file)});
});
await page.addInitScript(()=>{
  window.SpeechRecognition=class { constructor(){window.testRecognition=this;}start(){this.onstart?.();}stop(){this.onend?.();}abort(){this.onend?.();} };
  window.webkitSpeechRecognition=window.SpeechRecognition;
});
await page.goto('https://ads-test.invalid/');
await page.waitForFunction(()=>typeof routingProvider!=='undefined'&&routingProvider!==null);
await page.evaluate(()=>{
  const now=currentTime();
  state.serviceDate=localServiceDate();
  state.clockMode='device';
  state.trips=[
    {...state.trips[0],id:'F-001',who:'Fictional One',status:6,outcome:'Completed',actual:{Finished:now,'Arrived at Drop-Off':now},scheduled:now-30,pickupArea:'Public Park A, NY',dropArea:'Public Library A, NY'},
    {...state.trips[1],id:'F-002',who:'Fictional Two',status:0,outcome:null,actual:{},scheduled:now+90,drive:10,reposition:10,pickupArea:'Public Park B, NY',dropArea:'Public Library B, NY',ignoreForPlan:false}
  ];
  state.settings.early=10;
  window.testRequests=[];
  routingProvider.personalStopRequest=async(kind,body)=>{window.testRequests.push({kind,body});return kind==='places'?{places:[{id:'fake-cvs',name:'Fictional Pharmacy',address:'1 Sample Ave, Brentwood, NY'}]}:{minutes:10,trafficAware:true};};
  routingProvider.personalStopLocation=()=>({latitude:40.7,longitude:-73.2});
  render();
});
await page.locator('#driverToolsToggle').click();
await page.locator('#openAskDispatch').click();
assert.equal(await page.locator('#askDispatch').isVisible(),true);
await page.locator('#voiceAskDispatch').click();
await page.evaluate(()=>window.testRecognition.onend());
assert.match(await page.locator('#dispatchAnswer').innerText(),/No speech was captured/);
await page.locator('#keyboardAskDispatch').click();
assert.equal(await page.locator('#dispatchQuestion').evaluate(el=>el===document.activeElement),true);
await page.locator('#dispatchQuestion').fill('Will I be anywhere near CVS in Brentwood today so I can pick up medication?');
await page.locator('#submitAskDispatch').click();
await page.waitForFunction(()=>document.querySelector('#dispatchAnswer').textContent.includes('Possible stop:'));
assert.match(await page.locator('#dispatchAnswer').innerText(),/Fictional Pharmacy/);
assert.equal((await page.evaluate(()=>window.testRequests)).length,3);
const bounds=await page.locator('#askDispatch').boundingBox();assert.ok(bounds.x>=0&&bounds.y>=0&&bounds.x+bounds.width<=1181&&bounds.y+bounds.height<=821);
assert.equal(await page.locator('#dispatchStopMap').isVisible(),true);
await page.locator('#clearAskDispatch').click();
assert.equal(await page.locator('#dispatchQuestion').inputValue(),'');
await page.locator('#closeAskDispatch').click();
assert.equal(await page.locator('#askDispatch').isVisible(),false);
console.log('iPad-sized Chromium interaction passed: real dialog, controls, keyboard focus, mocked speech, actual project model, simulated lookup and detour, clear/close, visible in viewport. Browser errors:',errors);
assert.deepEqual(errors,[]);
}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
