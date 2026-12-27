// Random hands at the wall while somebody else rebuilds and the wave goes on: no piece is in two places of one's plan, and all that lies there is to be seen.
const n=()=>page.room.state.night, view=document.getElementById('view'); let seed=7; const rnd=(k)=>{seed=(seed*1103515245+12345)%2147483648;return Math.floor(seed/65536)%k;};
page.room.say([2,2,1,0,0]); for(let i=0;i<4;i++)page.step(); document.getElementById('start').hidden=true; page.room.say([1]); page.step(8); let g=0; while(n().phase!=='wall'&&g++<12000)page.step(64);
const adv=(k)=>{for(let i=0;i<k;i++){page.step();advanceTime(17);}flush();}; adv(10); const [k,a,b]=page.wall.scale, ev=(t,x,y)=>view.dispatchEvent(new PointerEvent(t,{clientX:x*k+a,clientY:y*k+b,bubbles:true,button:0}));
const bad=[], seen=new Set(); let trail=[]; const check=(what)=>{trail.push(what); if(trail.length>6)trail.shift(); const all=[...page.wall.mine.values()].flat(); if(new Set(all).size!==all.length){const key=what.split(' ')[0]; if(!seen.has(key)){seen.add(key);bad.push(trail.join(' | ')+' => '+JSON.stringify([...page.wall.mine]));} page.wall.clear();}};
const fresh=()=>{const w=n().wall; page.wall.clear(); w.spots=[{place:0,ids:[0,1,2]},{place:4,ids:[36,37,38]},{place:8,ids:[9,10,11,12]},{place:12,ids:[4,22]}].filter((s)=>s.place!==12); w.foot=[3,4,5,13,14,18,19,20,21,22,39,40]; w.at=rnd(3)-1; w.hand=0; n().rest=0; n().ready.fill?.(0); trail=[];};
const whole=()=>{const w=n().wall,all=[...w.foot,...w.spots.flatMap((s)=>s.ids)].sort((a,b)=>a-b).join(),got=page.wall.rects.pieces.map((r)=>r.id).sort((a,b)=>a-b).join();if(all!==got&&!seen.has("w")){seen.add("w");bad.push("DRAWN "+trail.join(" | ")+" => "+JSON.stringify([...page.wall.mine])+" wall "+JSON.stringify(w.spots)+" missing "+all.split(",").filter((i)=>!got.split(",").includes(i)));}};
const slots=()=>page.wall.rects.slots, any=(l)=>l[rnd(l.length)], mid=(r)=>[r.x+Math.min(r.w,40)/2,r.y+r.h/2]; let acts=0; const end=Date.now()+15000;
while(Date.now()<end&&acts<6000){ if(acts%25===0){fresh();adv(2);} acts++; const w=n().wall, r=page.wall.rects, what=rnd(10);
 if(what<3&&r.pieces.length){const [x,y]=mid(any(r.pieces));ev('pointermove',x,y);ev('pointerdown',x,y);ev('pointerup',x,y);check('click');}
 else if(what<5&&r.sets.length){const [x,y]=mid(any(r.sets));ev('pointermove',x,y);ev('pointerdown',x,y);ev('pointerup',x,y);check('handle');}
 else if(what<6&&slots().length){const o=any(slots());ev('pointermove',o.x+o.w-9,o.y+9);ev('pointerdown',o.x+o.w-9,o.y+9);ev('pointerup',o.x+o.w-9,o.y+9);check('place '+o.place);}
 else if(what<8&&(r.sets.length+r.pieces.length)){const from=mid(any(rnd(2)&&r.sets.length?r.sets:r.pieces)),o=any(slots());ev('pointermove',...from);ev('pointerdown',...from);ev('pointermove',o.x+120,o.y+50);if(!rnd(3)&&w.spots.length){const s=any(w.spots),to=rnd(15);if(!w.spots.some((q)=>q.place===to)){s.place=to;w.hand=1;}adv(1);}ev('pointerup',o.x+120,o.y+50);check('drag '+o.place);}
 else if(what<9&&w.spots.length){const s=any(w.spots),to=rnd(15);if(!w.spots.some((q)=>q.place===to)){s.place=to;w.hand=1;}adv(1);check('other '+to);}
 else {if(w.at>=0&&w.at<3)w.at++;w.hand=-1;adv(1);check('wave');}
 if(acts%3===0){adv(1);check("frame");whole();}
}
assert(acts > 200, `only ${acts} moves`); assert(!bad.length, bad.join('\n')); console.log(`drafts: ${acts} moves, nothing twice, nothing out of sight`);
