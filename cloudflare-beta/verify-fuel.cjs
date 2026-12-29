const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('assets/find-gas.js','utf8');
const ids=['gasDialog','findGas','gasStatus','gasResults','gasGrade','gasRefresh','gasStations','gasSearchPrices','gasSearchNearby','gasBudget','gasRange','gasSource'];
const fixture = [
  {name:'Nearest fictional station',miles:0.4,prices:{REGULAR_UNLEADED:{amount:3.59},DIESEL:{amount:4.19}}},
  {name:'No price fictional station',miles:0.8,prices:{}},
  {name:'Lowest fictional station',miles:5.5,prices:{REGULAR_UNLEADED:{amount:2.99,updatedAt:'2026-12-29T12:00:00Z'}},directions:'https://www.google.com/maps/dir/?api=1&destination=Test'},
];
const usage={remaining:5,limit:6,minuteRemaining:1};
const settle=()=>new Promise(resolve=>setImmediate(resolve));
function setup({configured=true,unlocked=true,location=true,remaining=5,minuteRemaining=1,error=null}={}){
 class Element{
   constructor(){this.children=[];this.events={};}
   addEventListener(k,fn){this.events[k]=fn;}
   append(...nodes){this.children.push(...nodes);}
   replaceChildren(){this.children=[];}
   showModal(){this.open=true;}
   close(){this.open=false;this.events.close();}
 }
 const elements=Object.fromEntries(ids.map(id=>[id,new Element()]));
 elements.gasGrade.value='REGULAR_UNLEADED';
 const requests=[];let gps=0;
 const context={document:{getElementById:id=>elements[id],createElement:()=>new Element()},navigator:{geolocation:{getCurrentPosition:(ok,fail)=>{gps++;location?ok({coords:{latitude:40.7,longitude:-73.2}}):fail();}}},AbortController,Intl,Date,encodeURIComponent,
  fetch:async(path,options)=>{requests.push({path,options});return path.endsWith('/status')?{ok:true,json:async()=>({configured,unlocked,usage:{...usage,remaining,minuteRemaining}})}:{ok:!error,json:async()=>error?{error}:{stations:fixture,attributions:[],usage}}}};
 vm.runInNewContext(source,context);
 return {elements,requests,gps:()=>gps};
}
(async()=>{
 const {elements:e,requests,gps}=setup();
 e.findGas.events.click();await settle();
 assert.equal(e.gasDialog.open,true);assert.equal(gps(),1);assert.deepEqual(requests.map(x=>x.path),['/api/fuel/status','/api/fuel']);
 assert.deepEqual(JSON.parse(requests[1].options.body),{latitude:40.7,longitude:-73.2});
 assert.equal(e.gasStations.children.length,3);
 assert.match(e.gasStations.children[0].children[0].textContent,/Lowest fictional station/);
 assert.equal(e.gasStations.children[0].children[1].textContent,'$2.99/gal');
 assert.equal(e.gasStations.children[0].children[3].href,fixture[2].directions);
 assert.equal(e.gasStations.children[2].children[1].textContent,'Price unavailable');
 assert.match(e.gasRange.textContent,/among 3 returned stations/);
 e.gasGrade.value='DIESEL';e.gasGrade.events.change();
 assert.match(e.gasStations.children[0].children[0].textContent,/Nearest fictional/);assert.equal(requests.length,2,'Changing grade does not contact Google');
 assert.match(e.gasSearchPrices.href,/diesel%20prices%20near%20me/);
 e.gasDialog.close();assert.equal(e.gasResults.hidden,true);
 for(const scenario of [{configured:false},{unlocked:false},{remaining:0},{minuteRemaining:0},{location:false},{error:'FUEL_PROVIDER_REJECTED'}]){
   const t=setup(scenario); t.elements.findGas.events.click();await settle();
   assert.equal(t.requests.length,scenario.error?2:1);
   assert.equal(t.gps(),scenario.error||scenario.location===false?1:0);
   assert.match(t.elements.gasStatus.textContent,/nearby|Maps and Search/i);
   assert.equal(t.elements.gasResults.hidden,true);
   assert.match(t.elements.gasSearchPrices.href,/gas%20prices%20near%20me/);
 }
 console.log('Find Gas passes one-tap local results, price ranking, missing prices, directions, grade selection without additional requests, and no-typing fallback tests.');
})().catch(e=>{console.error(e);process.exitCode=1;});
