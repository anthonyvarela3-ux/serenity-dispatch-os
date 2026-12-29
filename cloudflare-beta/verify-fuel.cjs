const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('assets/find-gas.js','utf8');
const ids=['gasDialog','findGas','gasStatus','gasResults','gasGrade','gasRefresh','gasStations','gasSearchPrices','gasSearchNearby','gasBudget','gasRange','gasSource'];
const fixture = [
  {name:'Nearest fictional station',miles:0.4,prices:{REGULAR_UNLEADED:{amount:3.59},DIESEL:{amount:4.19}},directions:'https://www.google.com/maps/dir/?api=1&destination=Nearest+Test&destination_place_id=nearest-test'},
  {name:'No price fictional station',miles:0.8,prices:{},directions:'https://www.google.com/maps/dir/?api=1&destination=No+Price+Test'},
  {name:'Invalid fictional station',miles:1.2,prices:{},directions:'https://www.google.com/maps/search/?api=1&query=Wrong'},
  {name:'Missing destination fictional station',miles:1.3,prices:{},directions:'https://www.google.com/maps/dir/?api=1'},
  {name:'Lowest fictional station',miles:5.5,prices:{REGULAR_UNLEADED:{amount:2.99,updatedAt:'2026-12-29T12:00:00Z'}},directions:'https://www.google.com/maps/dir/?api=1&destination=Test&destination_place_id=exact-test&origin=Old+Origin'},
];
const usage={remaining:5,limit:6,minuteRemaining:1};
const settle=()=>new Promise(resolve=>setImmediate(resolve));
function setup({configured=true,unlocked=true,location=true,remaining=5,minuteRemaining=1,error=null}={}){
 class Element{
   constructor(tagName=''){this.tagName=tagName;this.children=[];this.events={};this.attributes={};}
   setAttribute(k,v){this.attributes[k]=v;}
   addEventListener(k,fn){this.events[k]=fn;}
   append(...nodes){this.children.push(...nodes);}
   replaceChildren(){this.children=[];}
   showModal(){this.open=true;}
   close(){this.open=false;this.events.close();}
 }
 const elements=Object.fromEntries(ids.map(id=>[id,new Element()]));
 elements.gasGrade.value='REGULAR_UNLEADED';
 const requests=[];let gps=0; const checkedAt=Date.parse('2026-12-29T12:00:00Z');
 let nextStatus={configured,unlocked,usage:{...usage,remaining,minuteRemaining}}, nextError=error;
 const context={document:{getElementById:id=>elements[id],createElement:tag=>new Element(tag)},navigator:{geolocation:{getCurrentPosition:(ok,fail)=>{gps++;location?ok({coords:{latitude:40.7,longitude:-73.2}}):fail();}}},AbortController,Intl,Date,URL,encodeURIComponent,
  fetch:async(path,options)=>{requests.push({path,options});return path.endsWith('/status')?{ok:true,json:async()=>(nextStatus)}:{ok:!nextError,json:async()=>nextError?{error:nextError}:{stations:fixture,attributions:[],usage,checkedAt}}}};
 vm.runInNewContext(source,context);
 return {elements,requests,gps:()=>gps,setStatus:status=>{nextStatus=status;},setError:error=>{nextError=error;}};
}
(async()=>{
 const {elements:e,requests,gps}=setup();
 e.findGas.events.click();await settle();
 assert.equal(e.gasDialog.open,true);assert.equal(gps(),1);assert.deepEqual(requests.map(x=>x.path),['/api/fuel/status','/api/fuel']);
 assert.deepEqual(JSON.parse(requests[1].options.body),{latitude:40.7,longitude:-73.2});
 assert.equal(e.gasStations.children.length,5);
 const entry=e.gasStations.children[0].children[0];
 assert.equal(e.gasStations.children[0].children.length,1,'One action wraps the entire station');
 assert.equal(entry.tagName,'a');
 assert.match(entry.children[0].textContent,/Lowest fictional station/);
 assert.equal(entry.children[1].textContent,'$2.99/gal');
 assert.match(entry.children[1].className,/gas-price-reported/);
 assert.match(e.gasSource.textContent,/Last lookup: Dec 29, 7:00 AM ET/);
 assert.equal(entry.children[3].textContent,'Directions →');
 assert.match(entry.attributes['aria-label'],/Lowest fictional station.*Open driving directions/);
 const url=new URL(entry.href);
 assert.equal(url.origin,'https://www.google.com');
 assert.equal(url.pathname,'/maps/dir/');
 assert.equal(url.searchParams.get('destination'),'Test');
 assert.equal(url.searchParams.get('destination_place_id'),'exact-test');
 assert.equal(url.searchParams.get('dir_action'),'navigate');
 assert.equal(url.searchParams.get('travelmode'),'driving');
 assert.equal(url.searchParams.has('origin'),false,'Uses the device location');
 assert.equal(entry.target,'_blank');assert.equal(entry.rel,'noopener noreferrer');
 assert.equal(entry.children.some(node=>node.tagName==='a'),false,'No nested links');
 assert.equal(e.gasStations.children[1].children[0].tagName,'a');
 assert.equal(e.gasStations.children[2].children[0].tagName,'a','An unpriced station is still navigable');
 assert.equal(e.gasStations.children[2].children[0].children[1].textContent,'Price unavailable');
 for(const row of e.gasStations.children.slice(3)){
   assert.equal(row.children[0].tagName,'div');assert.equal(row.children[0].href,undefined);
   assert.equal(row.children[0].children[3].textContent,'Directions unavailable');
 }
 assert.match(e.gasRange.textContent,/among 5 returned stations/);
 assert.match(e.gasStatus.textContent,/Tap a station to open directions/);
 e.gasGrade.value='DIESEL';e.gasGrade.events.change();
 assert.match(e.gasStations.children[0].children[0].children[0].textContent,/Nearest fictional/);assert.equal(requests.length,2,'Changing grade does not contact Google');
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
 // A blocked refresh after a successful lookup must not wipe out the
 // currently rendered prices, exact directions, or their timestamps.
 for(const [label,update] of [
   ['minute limit',t=>t.setStatus({configured:true,unlocked:true,usage:{...usage,minuteRemaining:0}})],
   ['daily limit',t=>t.setStatus({configured:true,unlocked:true,usage:{...usage,remaining:0}})],
   ['lock expired',t=>t.setStatus({configured:true,unlocked:false,usage:null})],
   ['provider rejected',t=>t.setError('FUEL_PROVIDER_REJECTED')]
 ]){
   const t=setup();const el=t.elements;
   el.findGas.events.click();await settle();
   const before=el.gasStations.children[0], source=el.gasSource.textContent;
   update(t);el.gasRefresh.events.click();await settle();
   assert.equal(el.gasResults.hidden,false,label);
   assert.equal(el.gasStations.children[0],before,label);
   assert.equal(before.children[0].children[1].textContent,'$2.99/gal',label);
   assert.match(before.children[0].href,/dir_action=navigate/,label);
   assert.equal(el.gasSource.textContent,source,label);
   assert.match(el.gasStatus.textContent,/Prices not refreshed. Showing last results from Dec 29, 7:00 AM ET/,label);
   assert.equal(t.requests.length,label==='provider rejected'?4:3,label+' avoids extra paid lookup');
   el.gasDialog.close();assert.equal(el.gasStations.children.length,0,'No price cache after close');
 }
 console.log('Find Gas passes one-tap local results, price ranking, missing prices, whole-entry exact-destination driving navigation, unavailable destinations, grade selection without additional requests, no-typing fallbacks, and preservation of prices and map links during failed refreshes.');
})().catch(e=>{console.error(e);process.exitCode=1;});
