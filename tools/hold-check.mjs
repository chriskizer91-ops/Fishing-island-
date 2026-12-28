// Checks how he holds a fish, lifted or left in the water, by measuring it: do his arms or legs pass through the side of
// the boat at any moment, and does his hand reach the fish?   npm run build && node tools/hold-check.mjs yacht:marlin:800:3 ...
// (spot:species:pounds:size class, 0 = Baby). "arm in the wood" should be 0 frames, legs 0.02 or less, short near 0.
import { chromium } from 'playwright-core';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const game = pathToFileURL(join(dirname(fileURLToPath(import.meta.url)), '../dist/fishing-island.html')).href;
const b=await chromium.launch({args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:160,height:100}});p.on('pageerror',e=>console.log('ERR '+e));
await p.goto(game);await p.waitForFunction(()=>window.__game?.ready(),null,{timeout:60000});
let spot='';for(const a of process.argv.slice(2)){const [sp,want,lb,cls]=a.split(':');
if(sp!==spot){await p.evaluate((s)=>{const t=document.querySelector(`[data-trip="${s}"]`);if(!t){[...document.querySelectorAll('button')].find(x=>/where to fish/i.test(x.textContent)).click()}document.querySelector(`[data-trip="${s}"]`).click()},sp);spot=sp;await p.waitForTimeout(3500);}
console.log(a,await p.evaluate(async([want,lb,cls])=>{window.__raf??=window.requestAnimationFrame;window.requestAnimationFrame=()=>0;const g=window.__game,s=g.session,w=s.swimmers.find(x=>x.fish.species===want);if(!w)return 'not here';w.mode='hooked';w.fish.oz=lb*16;w.fish.classIndex=cls;s.aim=0;s.land={x:0,y:6};w.x=0;w.y=3;s.target=w;s.phase='fight';s.reel=1;s.fight={oz:w.fish.oz,rod:g.save.rod,strength:.1,dist:9,dist0:30,maxDist:80,tension:.2,stamina:0,mood:'rest',moodT:60,side:1,sideT:60,time:0,landable:true,result:'',bolted:3,tough:1,breath:1,braced:false};g.frame(.01);g.paintNow();s.fight.dist=1.2;for(let i=0;i<80&&!g.landing();i++)g.frame(.05);
await new Promise(r=>setTimeout(r,300));const st=g.stage,man=st.man;let leg=0,n=0,inwood=0,deep=0,sh=[0,0],where='',first=0,last=0;
while(g.landingTime()<3.0)g.frame(.05);
while(g.landing()&&n<200){g.frame(1/30);if(!g.landing())break;if(g.landingTime()<3.2)continue;n++;
let bad=0;for(const S of ['L','R']){const q=['upperarm01','lowerarm01','wrist'].map(k=>man.at(k+'.'+S));for(let i=0;i<2;i++)for(let k=0;k<=8;k++){const v=q[i].clone().lerp(q[i+1],k/8);const railOut=st.manZ-st.edgeZ,railIn=railOut-.155;const pen=Math.min(v.z-(railIn-.03),(railOut+.03)-v.z,.55-v.y);if(pen>bad){bad=pen;where=S+['upper','fore'][i]+k+` y${v.y.toFixed(2)} z${v.z.toFixed(2)}`}}}
for(const S of ['L','R']){const q=['upperleg01','lowerleg01','foot'].map(k=>man.at(k+'.'+S));for(let i=0;i<2;i++)for(let k=0;k<=8;k++){const v=q[i].clone().lerp(q[i+1],k/8);const pen=Math.min(v.z+.05-(st.manZ-st.edgeZ-.155),.55-v.y);if(pen>leg)leg=pen}}
if(bad>.02){inwood++;last=g.landingTime();first||=last}deep=Math.max(deep,bad);if(g.landingTime()>6.3)sh[0]=Math.max(sh[0],st.short);else sh[1]=Math.max(sh[1],st.short)}
const L=st.c?.length;s.t=5;if(g.landing()){}return `${st.stays?'stays':'lifted'} frames ${n}, arm in the wood ${inwood} (deepest ${deep.toFixed(2)} ${where}${first?` from ${first.toFixed(1)} to ${last.toFixed(1)} s`:''}), legs through by ${leg.toFixed(2)}, hand short: quiet ${sh[0].toFixed(2)} struggle ${sh[1].toFixed(2)}, bend ${st.bend.toFixed(2)} raise ${st.raise.toFixed(2)}`},[want,+lb,+cls]));
await p.evaluate(()=>{const g=window.__game;for(let i=0;i<400&&g.landing();i++)g.frame(.05);for(let i=0;i<20;i++)g.frame(.05);window.__game.session.phase='aim';document.getElementById('cardSheet').className='sheet'});}
await b.close();
