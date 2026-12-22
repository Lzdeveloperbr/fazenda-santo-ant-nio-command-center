export type EarNotches={ones:number;threes:number;tip100:number;hole400:number;tens:number;thirties:number;tip200:number;hole800:number};
const DENOMS=[{v:800,k:"hole800",max:1},{v:400,k:"hole400",max:1},{v:200,k:"tip200",max:1},{v:100,k:"tip100",max:1},{v:30,k:"thirties",max:3},{v:10,k:"tens",max:2},{v:3,k:"threes",max:3},{v:1,k:"ones",max:2}] as const;
export function decodeAustralianMark(n:number):EarNotches|null{if(!Number.isInteger(n)||n<1||n>1599)return null;let rem=n;const o:any={ones:0,threes:0,tip100:0,hole400:0,tens:0,thirties:0,tip200:0,hole800:0};for(const d of DENOMS){o[d.k]=Math.min(d.max,Math.floor(rem/d.v));rem-=o[d.k]*d.v;}return rem===0?o:null;}
export function australianEarTotals(m:EarNotches){return{right:m.ones+m.threes*3+m.tip100*100+m.hole400*400,left:m.tens*10+m.thirties*30+m.tip200*200+m.hole800*800};}
export function buildAutomaticRationTimeline(date:string){const offsets=[0,15,46,61,76,92];const names=["Ração 1","Ração 2","Ração 3","Ração 4","Ração 5","Ração 6","Ração 7 — FINAL"];const add=(v:number)=>{const d=new Date(date+"T12:00:00");d.setDate(d.getDate()+v);return d.toISOString().slice(0,10)};return names.map((name,i)=>({name,date:i<6?add(offsets[i]!):null,startOffset:i<6?offsets[i]!:null}));}
/** Próximo número australiano livre (1 a 1.599). O banco não deixa repetir; null = acabaram. */
export function nextEarNumber(used: (number | null)[]): number | null {
  const taken = new Set(used.filter((n): n is number => n !== null));
  const next = Math.max(0, ...taken) + 1;
  if (next <= 1599) return next;
  for (let n = 1; n <= 1599; n++) if (!taken.has(n)) return n;
  return null;
}
