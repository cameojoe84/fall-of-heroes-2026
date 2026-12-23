"use strict";
const DATA=window.FOH_DATA;
const plot=document.getElementById('plot'),count=document.getElementById('count'),fit=document.getElementById('fit'),status=document.getElementById('status'),summary=document.getElementById('stage-summary');
const stageButtons=Array.from(document.querySelectorAll('[data-stage]'));
const nativeSymbols=['circle','square','triangle-up','diamond','triangle-down','cross','x','triangle-right','triangle-left','hexagon','hexagon2','star','pentagon','octagon','diamond-tall','y-down','y-up','y-left','y-right','cross-thin','x-thin','line-ns','line-ew','circle-open-dot','hexagram','star-triangle-up','star-diamond','circle-cross','bowtie','hash'];
const baseSeries=DATA.series.map((s,index)=>({name:s.name,color:s.color,index,symbol:nativeSymbols[index]}));
const numfmt=new Intl.NumberFormat('en-US');
const stageSettings={
 all:{label:'All games',dates:'October 15 – December 20, 2026',legend:'Fighter — final W–L'},
 group:{label:'Group stage',dates:'October 15 – November 15, 2026',legend:'Fighter — group W–L'},
 bracket:{label:'Bracket stage',dates:'November 16 – December 20, 2026',legend:'Fighter — bracket W–L'}
};
function dateKey(date){
 const m=/^([A-Za-z]{3})\s+(\d{1,2}),\s*(\d{4})$/.exec(date);
 if(!m)throw new Error('Invalid date in game log: '+date);
 const month=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'].indexOf(m[1])+1;
 if(!month)throw new Error('Invalid month: '+date);
 return Number(m[3])*10000+month*100+Number(m[2]);
}
const allGames=DATA.games.map((g,i)=>({g,original:i+1,key:dateKey(g[0])}));
const stageGames={
 all:allGames,
 group:allGames.filter(g=>g.key<=20261115),
 bracket:allGames.filter(g=>g.key>=20261116)
};
for(const [stage,gs] of Object.entries(stageGames))document.getElementById(stage+'-number').textContent=numfmt.format(gs.length);
if(stageGames.group.length+stageGames.bracket.length!==allGames.length)throw new Error('Stage partition does not match tournament log');
function stageSeries(stage){
 const ss=baseSeries.map(s=>({...s,w:0,l:0,points:[]}));
 stageGames[stage].forEach(({g},i)=>{
   const w=ss[g[4]],l=ss[g[5]];
   w.w++;l.l++;
   w.points.push([i+1,w.w-w.l]);
   l.points.push([i+1,l.w-l.l]);
 });
 return ss.filter(s=>s.points.length);
}
const stageData=Object.fromEntries(Object.keys(stageSettings).map(s=>[s,stageSeries(s)]));
// Verify the partition and reconstructed all-stage records against the original data.
for(const original of DATA.series){
 const rec=stageData.all.find(s=>s.name===original.name);
 if(!rec||rec.w!==original.w||rec.l!==original.l||JSON.stringify(rec.points)!==JSON.stringify(original.points))throw new Error('Reconstructed records differ for '+original.name);
}
for(const [stage,ss] of Object.entries(stageData)){
 const wins=ss.reduce((n,s)=>n+s.w,0),losses=ss.reduce((n,s)=>n+s.l,0);
 if(wins!==stageGames[stage].length||losses!==stageGames[stage].length)throw new Error('Inconsistent stage totals');
}
const visibility=new Map(baseSeries.map(s=>[s.index,true]));
let currentStage='all',groups=[],traces=[],fullRange=[-1,1],rendering=false;
function esc(x){return String(x??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')}
function bounds(ss){
 let lo=0,hi=0;
 for(const s of ss)for(const p of s.points){lo=Math.min(lo,p[1]);hi=Math.max(hi,p[1])}
 const span=hi-lo,step=span>35?5:span>15?2:1;
 return [Math.floor((lo-1.7)/step)*step,Math.ceil((hi+1.7)/step)*step];
}
function getSmall(){return window.innerWidth<=850}
function getSpacedPoints(ss,nGames,range){
 const selected=new Map(),small=getSmall();
 const width=Math.max(300,plot.clientWidth-(small?60:290)),height=Math.max(410,plot.clientHeight-(small?540:80));
 const scaleX=width/(nGames+Math.max(3,Math.ceil(nGames*.005))),scaleY=height/(range[1]-range[0]);
 const used=[],gap=small?14:13;
 // Scale symbol intervals to the number of games in the selected stage.
 const interval=Math.max(12,Math.ceil(nGames/Math.max(3,width/77)));
 for(const s of [...ss].sort((a,b)=>a.points.length-b.points.length||a.index-b.index)){
   const ps=s.points,first=ps[0][0],last=ps.at(-1)[0],n=Math.max(1,Math.min(ps.length,Math.floor((last-first)/interval)+1)),chosen=[];
   for(let j=0;j<n;j++){
     const target=n===1?(first+last)/2:first+(last-first)*j/(n-1);
     const ordered=ps.map((p,i)=>i).sort((a,b)=>Math.abs(ps[a][0]-target)-Math.abs(ps[b][0]-target));
     for(const k of ordered){
       const [x,y]=ps[k];
       if(chosen.includes(k)||chosen.some(i=>Math.abs(ps[i][0]-x)*scaleX<32))continue;
       if(Math.abs(x-target)>interval*.7&&chosen.length)break;
       if(used.some(u=>Math.hypot((x-u[0])*scaleX,(y-u[1])*scaleY)<gap))continue;
       chosen.push(k);used.push(ps[k]);break;
     }
   }
   if(!chosen.length){
     let best=0,dist=-1;
     for(let i=0;i<ps.length;i++){const [x,y]=ps[i];let d=used.length?Math.min(...used.map(u=>Math.hypot((x-u[0])*scaleX,(y-u[1])*scaleY))):Infinity;if(d>dist){best=i;dist=d}}
     chosen.push(best);used.push(ps[best]);
   }
   selected.set(s.index,chosen.sort((a,b)=>a-b));
 }
 return selected;
}
function createTraces(stage){
 const ss=stageData[stage],gs=stageGames[stage];
 fullRange=bounds(ss);
 const selected=getSpacedPoints(ss,gs.length,fullRange);
 const nextTraces=[],nextGroups=[];
 function gameInfo(game,net,s){
  const {g,original}=gs[game-1],w=baseSeries[g[4]],l=baseSeries[g[5]];
  return [esc(g[0]+(g[1]?' · '+g[1]:'')),esc(g[2]),esc(g[3]),esc(w.name),esc(l.name),net,esc(s.name),original];
 }
 const hovertemplate='<b>%{customdata[6]}</b><br>'+ (stage==='all'?'Game %{x}':'Stage game %{x} (tournament game %{customdata[7]})')+' · %{customdata[2]}<br>%{customdata[0]}<br>%{customdata[1]}<br>Winner: %{customdata[3]}<br>Loser: %{customdata[4]}<br>Net wins: %{customdata[5]:+d}<extra></extra>';
 for(const s of [...ss].sort((a,b)=>a.name.localeCompare(b.name))){
  const pts=s.points,x=pts.map(p=>p[0]),y=pts.map(p=>p[1]),info=pts.map(p=>gameInfo(p[0],p[1],s));
  const group='fighter-'+s.index,firstTrace=nextTraces.length,visible=visibility.get(s.index)?true:'legendonly';
  nextTraces.push({type:'scatter',mode:'lines',name:s.name,legendgroup:group,showlegend:false,visible,x:[0,...x],y:[0,...y],line:{color:s.color,shape:'hv',width:1.55},hoverinfo:'skip',connectgaps:false});
  let last=0;
  const direction=y.map(v=>{const symbol=v>last?'triangle-up':'triangle-down';last=v;return symbol});
  nextTraces.push({type:'scatter',mode:'markers',name:s.name,legendgroup:group,showlegend:false,visible,x,y,customdata:info,marker:{symbol:direction,size:5,color:s.color,opacity:.88,line:{width:0}},hovertemplate});
  const chosen=selected.get(s.index);
  nextTraces.push({type:'scatter',mode:'markers',name:s.name+'  '+s.w+'–'+s.l,legendgroup:group,showlegend:true,visible,
    x:chosen.map(i=>x[i]),y:chosen.map(i=>y[i]),customdata:chosen.map(i=>info[i]),marker:{symbol:s.symbol,size:10,color:s.color,line:{color:'#ffffff',width:1.1}},hovertemplate,legendrank:nextGroups.length});
  nextGroups.push({s,indices:[firstTrace,firstTrace+1,firstTrace+2],legendIndex:firstTrace+2});
 }
 return {nextTraces,nextGroups};
}
function tickStep(n,small){return n>700?(small?200:100):n>350?(small?100:50):(small?50:25)}
function layoutGeometry(small,stage){
 const title={text:stageSettings[stage].legend,font:{size:small?13:14}};
 return small?{
  margin:{l:55,r:14,t:36,b:100},legend:{orientation:'h',x:0,y:-.16,xanchor:'left',yanchor:'top',entrywidth:.48,entrywidthmode:'fraction',traceorder:'normal',groupclick:'togglegroup',font:{size:12,color:'#eee'},bgcolor:'#141414',bordercolor:'#646464',borderwidth:1,title}
 }:{
  margin:{l:67,r:260,t:38,b:70},legend:{orientation:'v',x:1.018,y:1,xanchor:'left',yanchor:'top',traceorder:'normal',groupclick:'togglegroup',font:{size:13,color:'#eee'},bgcolor:'#141414',bordercolor:'#646464',borderwidth:1,itemsizing:'constant',title}
 };
}
function createLayout(stage){
 const n=stageGames[stage].length,small=getSmall(),visible=stageData[stage].filter(s=>visibility.get(s.index));
 const yRange=fit.checked&&visible.length?bounds(visible):fullRange;
 return {...layoutGeometry(small,stage),autosize:true,paper_bgcolor:'#141414',plot_bgcolor:'#141414',font:{family:'system-ui, -apple-system, Segoe UI, sans-serif',color:'#f1f1f1',size:13},
 xaxis:{title:{text:stage==='all'?'Individual game number — oldest to newest':stageSettings[stage].label+' game number — oldest to newest',standoff:12},range:[0,n+Math.max(3,Math.ceil(n*.005))],tick0:0,dtick:tickStep(n,small),gridcolor:'#303030',zeroline:false,showline:true,mirror:true,linecolor:'#777',ticks:'outside',tickcolor:'#777',automargin:true},
 yaxis:{title:{text:'Cumulative wins minus losses',standoff:12},range:yRange,gridcolor:'#303030',zeroline:true,zerolinecolor:'#777',zerolinewidth:1.2,showline:true,mirror:true,linecolor:'#777',ticks:'outside',tickcolor:'#777',automargin:true},
 hovermode:'closest',hoverlabel:{bgcolor:'#202020',bordercolor:'#737373',font:{color:'#fff',size:13}},showlegend:true,dragmode:'zoom',uirevision:'foh-2026-'+stage};
}
const config={responsive:true,displaylogo:false,scrollZoom:false,modeBarButtonsToRemove:['select2d','lasso2d'],toImageButtonOptions:{format:'png',filename:'fall-of-heroes-progression',scale:2}};
function visibleGroups(){return groups.filter(g=>{const v=plot.data?.[g.legendIndex]?.visible;return v!==false&&v!=='legendonly'})}
function updateCount(){
 if(!plot.data||rendering)return;
 const visible=visibleGroups(),active=new Set(visible.map(g=>g.s.index));
 for(const g of groups)visibility.set(g.s.index,active.has(g.s.index));
 count.textContent=visible.length+' of '+groups.length+' fighters shown';
 if(fit.checked&&visible.length)Plotly.relayout(plot,{'yaxis.range':bounds(visible.map(g=>g.s)),'yaxis.autorange':false});
}
function updateSummary(stage){
 const ss=stageData[stage],gs=stageGames[stage];
 summary.textContent=(stage==='all'?'':stageSettings[stage].label+' · ')+stageSettings[stage].dates+' · '+numfmt.format(gs.length)+' games · '+ss.length+' fighters';
 for(const btn of stageButtons)btn.setAttribute('aria-pressed',String(btn.dataset.stage===stage));
}
async function setAll(show){
 if(!plot.data||rendering)return;
 // All / none applies to the active stage. Absent fighters retain their selection.
 await Plotly.restyle(plot,{visible:show?true:'legendonly'},traces.map((_,i)=>i));updateCount();
}
async function renderStage(stage,initial=false){
 if(rendering||(!initial&&stage===currentStage))return;
 if(!initial)updateCount();
 rendering=true;
 for(const b of stageButtons)b.disabled=true;
 try{
  currentStage=stage;
  const next=createTraces(stage);
  traces=next.nextTraces;groups=next.nextGroups;
  if(initial)await Plotly.newPlot(plot,traces,createLayout(stage),config);
  else await Plotly.react(plot,traces,createLayout(stage),config);
  config.toImageButtonOptions.filename='fall-of-heroes-'+stage+'-progression';
  updateSummary(stage);status.hidden=true;
 }catch(e){status.hidden=false;status.textContent='The chart could not load. Please refresh the page.';console.error(e)}
 finally{rendering=false;for(const b of stageButtons)b.disabled=false;updateCount()}
}
for(const btn of stageButtons)btn.addEventListener('click',()=>renderStage(btn.dataset.stage));
document.getElementById('showAll').addEventListener('click',()=>setAll(true));
document.getElementById('hideAll').addEventListener('click',()=>setAll(false));
fit.addEventListener('change',()=>{
 if(fit.checked)updateCount();else if(plot.data)Plotly.relayout(plot,{'yaxis.range':fullRange,'yaxis.autorange':false});
});
async function start(){
 if(!window.Plotly){status.textContent='Plotly could not load. Please refresh the page.';return}
 await renderStage('all',true);
 if(!plot.data)return;
 plot.on('plotly_restyle',updateCount);
 let small=getSmall();
 window.addEventListener('resize',()=>{
   const next=getSmall();if(next===small||rendering)return;small=next;
   const g=layoutGeometry(next,currentStage);
   Plotly.relayout(plot,{margin:g.margin,legend:g.legend,'xaxis.dtick':tickStep(stageGames[currentStage].length,next)});
 });
}
start();
