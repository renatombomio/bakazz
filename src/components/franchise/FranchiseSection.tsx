import { useId, useMemo, useRef, useState } from "react";
import "./franchise.css";
import {
  type FItem, type Franchise, type Kind, type Locale,
  initials, metaOf, placementOf, summaryOf, viaLabel,
} from "../../lib/anime/franchise-normalizer";

type Labels = {
  title: string; titleSeries: string; next: string; here: string;
  seasons: string; series: string; movies: string; specials: string; others: string;
  season: string; serie: string; byRelease: string;
  showAll: (n: number, kind: Kind) => string; showLess: string;
  between: (items: FItem[]) => string;
};
const ES: Labels = {
  title:"Temporadas y películas",titleSeries:"Series y películas",next:"Siguiente",here:"Estás aquí",
  seasons:"Temporadas",series:"Series",movies:"Películas",specials:"Especiales",others:"Relacionados",
  season:"Temporada",serie:"Serie",byRelease:"Por orden de estreno",
  showAll:(n,k)=>k==="movie"?(n===1?"Ver la película":`Ver las ${n} películas`):`Ver todos (${n})`,
  showLess:"Ver menos",between:m=>m.length===1?`Entre medias: ${m[0].title} (película)`:`Entre medias: ${m.length} películas`,
};
const EN: Labels = {
  title:"Seasons and movies",titleSeries:"Series and movies",next:"Next",here:"You are here",
  seasons:"Seasons",series:"Series",movies:"Movies",specials:"Specials",others:"Related",
  season:"Season",serie:"Series",byRelease:"In release order",
  showAll:n=>`Show all ${n}`,showLess:"Show less",
  between:m=>m.length===1?`In between: ${m[0].title} (movie)`:`In between: ${m.length} movies`,
};
const LIMIT=6;
const TAB_KIND:Record<string,Kind>={seasons:"season",movies:"movie",specials:"special",others:"other"};
const cx=(...values:(string|false|null|undefined)[])=>values.filter(Boolean).join(" ");

interface Props { franchise:Franchise; hrefFor:(id:number)=>string; locale?:Locale; }
function Thumb({item}:{item:FItem}) {
  return item.cover
    ? <img className="fr-thumb" src={item.cover} alt="" width={60} height={86} loading="lazy" decoding="async"/>
    : <span className="fr-thumb fr-thumb--empty" aria-hidden="true">{initials(item.title)}</span>;
}
function Row({item,franchise,hrefFor,labels,locale}:{item:FItem;franchise:Franchise;hrefFor:(id:number)=>string;labels:Labels;locale:Locale}) {
  let primary=item.title, secondary:string|null=null;
  if(item.kind==="season") {
    primary=franchise.numbered?`${labels.season} ${item.seasonNumber}`:item.title;
    secondary=franchise.numbered?item.title:labels.serie;
  } else if(item.kind==="movie") {
    secondary=[item.via==="ALTERNATIVE"?viaLabel(item.via,locale):null,placementOf(item,locale)].filter(Boolean).join(" · ")||null;
  } else secondary=viaLabel(item.via,locale)??placementOf(item,locale);
  const body=<><Thumb item={item}/><span className="fr-text"><span className="fr-primary"><span className="fr-primary-text">{primary}</span>{item.current&&<span className="fr-here">{labels.here}</span>}</span>{secondary&&<span className="fr-secondary">{secondary}</span>}{metaOf(item,locale)&&<span className="fr-meta">{metaOf(item,locale)}</span>}</span></>;
  return <li>{item.current?<div className="fr-row is-current" aria-current="page">{body}</div>:<a className="fr-row" href={hrefFor(item.id)}>{body}</a>}</li>;
}
export default function FranchiseSection({franchise:f,hrefFor,locale="es"}:Props) {
  const labels=locale==="es"?ES:EN, uid=useId();
  const tabs=useMemo(()=>([
    ["seasons",f.numbered?labels.seasons:labels.series,f.seasons],
    ["movies",labels.movies,f.movies],["specials",labels.specials,f.specials],["others",labels.others,f.others],
  ] as const).filter(([, ,items])=>items.length>0),[f,labels]);
  const initial=tabs.find(([key])=>TAB_KIND[key]===f.currentKind)?.[0]??tabs[0]?.[0]??"seasons";
  const [active,setActive]=useState<string>(initial);
  const [expanded,setExpanded]=useState<Record<string,boolean>>({});
  const tabRefs=useRef<Record<string,HTMLButtonElement|null>>({});
  if(!tabs.length)return null;
  const list=(tabs.find(([key])=>key===active)??tabs[0])[2];
  const currentIndex=list.findIndex(item=>item.current);
  const open=expanded[active]??currentIndex>=LIMIT;
  const visible=open?list:list.slice(0,LIMIT);
  const nextLabel=f.next?(f.numbered?`${labels.season} ${f.next.seasonNumber} · ${f.next.title}`:f.next.title):null;
  const onKey=(event:React.KeyboardEvent<HTMLButtonElement>,index:number)=>{
    const direction=event.key==="ArrowRight"?1:event.key==="ArrowLeft"?-1:0;
    if(!direction)return;
    event.preventDefault();
    const key=tabs[(index+direction+tabs.length)%tabs.length][0];
    setActive(key);tabRefs.current[key]?.focus();
  };
  return <section className="fr" aria-labelledby={`${uid}-title`}>
    <h2 className="fr-title" id={`${uid}-title`}>{f.numbered?labels.title:labels.titleSeries}</h2>
    <p className="fr-sub">{summaryOf(f,locale)}</p>
    {f.next&&<a className="fr-next" href={hrefFor(f.next.id)}><span className="fr-next-k">{labels.next}</span><span className="fr-next-v">{nextLabel}</span></a>}
    {f.next&&f.between.length>0&&<p className="fr-note">{labels.between(f.between)}</p>}
    {tabs.length>1&&<div className="fr-tabs" role="tablist" aria-label={labels.title}>
      {tabs.map(([key,label,items],index)=><button key={key} ref={el=>{tabRefs.current[key]=el;}} type="button" role="tab" id={`${uid}-tab-${key}`} aria-selected={active===key} aria-controls={`${uid}-panel`} tabIndex={active===key?0:-1} className={cx("fr-tab",active===key&&"is-on")} onClick={()=>setActive(key)} onKeyDown={event=>onKey(event,index)}>{label}<span className="fr-count">{items.length}</span></button>)}
    </div>}
    {active!=="seasons"&&list.some(item=>item.place)&&<p className="fr-order">{labels.byRelease}</p>}
    <ul className="fr-list" role={tabs.length>1?"tabpanel":undefined} id={`${uid}-panel`} aria-labelledby={tabs.length>1?`${uid}-tab-${active}`:undefined}>
      {visible.map(item=><Row key={item.id} item={item} franchise={f} hrefFor={hrefFor} labels={labels} locale={locale}/>)}
    </ul>
    {list.length>LIMIT&&<button type="button" className="fr-more" onClick={()=>setExpanded(state=>({...state,[active]:!open}))}>{open?labels.showLess:labels.showAll(list.length,TAB_KIND[active])}</button>}
  </section>;
}
