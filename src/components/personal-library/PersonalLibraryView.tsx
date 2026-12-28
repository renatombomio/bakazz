import { useEffect, useState } from "react";
import type { PersonalAnimeEntry } from "../../types/personal";
import { useT, type Lang } from "../../i18n";
import { getPersonalLibrary, subscribeToPersonalLibrary, hydratePersonalLibrary } from "../../data/personal-library";

type Mode = "WATCHED" | "PENDING";
interface Props { mode: Mode; lang?: Lang; }
interface Media {
  id:number;
  title?:{romaji?:string|null;english?:string|null};
  startDate?:{year?:number|null;month?:number|null;day?:number|null}|null;
  format?:string|null;
  coverImage?:{extraLarge?:string|null;large?:string|null};
}

const PAGE_SIZE = 15;

async function fetchMedia(ids:string[]):Promise<Record<string,Media|null>>{
  const result:Record<string,Media|null>={};
  const valid=ids.map(Number).filter(Number.isFinite);
  if(!valid.length)return result;
  const variables:Record<string,number>={};
  const fields=valid.map((id,i)=>{
    const key="id"+i; variables[key]=id;
    return `a${i}: Media(id: $${key}, type: ANIME) { id title { romaji english } startDate { year month day } format coverImage { extraLarge large } }`;
  }).join("\n");
  const definitions=valid.map((_,i)=>`$id${i}: Int!`).join(", ");
  try{
    const response=await fetch("https://graphql.anilist.co",{method:"POST",headers:{"Content-Type":"application/json",Accept:"application/json"},body:JSON.stringify({query:`query PersonalLibrary(${definitions}) { ${fields} }`,variables})});
    if(!response.ok)return result;
    const payload=await response.json();
    valid.forEach((id,i)=>{result[String(id)]=payload.data?.["a"+i]??null;});
    for(const id of valid){
      const key=String(id), item=result[key];
    }
  }catch{}
  return result;
}

function formatDate(date:Media["startDate"],lang:Lang){
  if(!date?.year)return lang === "en" ? "Unknown date" : "Fecha desconocida";
  if(!date.month||!date.day)return String(date.year);
  return new Date(date.year,date.month-1,date.day).toLocaleDateString(lang === "en" ? "en-GB" : "es-ES",{day:"numeric",month:"long",year:"numeric"});
}
function titleOf(media?:Media|null,fallback="Anime"){return media?.title?.romaji||media?.title?.english||fallback;}
function isMovie(media?:Media|null){return media?.format === "MOVIE";}

export default function PersonalLibraryView({mode,lang="es"}:Props){
  const t=useT(lang);
  const [entries,setEntries]=useState<PersonalAnimeEntry[]>([]);
  const [media,setMedia]=useState<Record<string,Media|null>>({});
  const [loading,setLoading]=useState(true);
  const [loadError,setLoadError]=useState(false);
  const [visible,setVisible]=useState(PAGE_SIZE);
  const visibleEntries=entries.slice(0,visible);
  const visibleIds=visibleEntries.map(entry=>entry.animeId).join("|");

  useEffect(()=>{
    void hydratePersonalLibrary();
    const sync=()=>setEntries(getPersonalLibrary().filter(entry=>entry.state.status===mode));
    sync();
    return subscribeToPersonalLibrary(sync);
  },[mode]);

  useEffect(()=>{
    setVisible(PAGE_SIZE);
  },[mode]);

  useEffect(()=>{
    let cancelled=false;
    const missing=visibleEntries.map(entry=>entry.animeId).filter(id=>!(id in media));
    if(!missing.length){setLoading(false);return;}
    setLoading(true);
    setLoadError(false);
    fetchMedia(missing).then(result=>{
      if(cancelled)return;
      setMedia(current=>({...current,...result}));
      const failed=missing.some(id=>result[id]===null);
      setLoadError(failed);
    }).catch(()=>{if(!cancelled)setLoadError(true);}).finally(()=>{if(!cancelled)setLoading(false);});
    return()=>{cancelled=true;};
  },[visibleIds]);

  const hasMore=visible<entries.length;

  if(loading&&!entries.length)return <p className="personal-library-status" role="status" aria-live="polite">{t("library.loading")}</p>;

  return <div className="personal-library-view">
    <div className="personal-library-intro"><h2 className="personal-library-title">{(()=>{const [a,...r]=(mode==="WATCHED"?t("library.journey"):t("library.saved")).split(" ");return r.length?<><span>{a}</span> <em>{r.join(" ")}</em></>:<em>{a}</em>;})()}</h2><div className="personal-library-count" aria-live="polite">
      {entries.length} {entries.length===1?t("library.anime"):t("library.animePlural")}
    </div></div>

    {loadError&&<p className="personal-library-status" role="status" aria-live="polite">{t("library.unavailable")}</p>}

    {visibleEntries.length?<div className="personal-library-grid">
      {visibleEntries.map(entry=>{
        const item=media[entry.animeId];
        const title=titleOf(item,t("detail.noTitle"));
        const image=item?.coverImage?.extraLarge||item?.coverImage?.large;
        const score=entry.state.personalScore;
        return <article className="personal-library-card" key={entry.animeId}>
          <a href={`${lang === "en" ? "/en" : ""}/anime/${entry.animeId}`} className="personal-library-link" aria-label={t("library.view").replace("{title}",title)}>
            <div className="personal-library-poster">
              {image?<img src={image} alt="" loading="lazy" onError={event=>{event.currentTarget.style.display="none";}}/>:<div className="personal-library-placeholder" aria-hidden="true"/>}
              <div className="personal-library-overlay">
                <h2>{title}</h2>
                <span>{item?.startDate?.year||"—"}</span>
              </div>
              <div className="personal-library-badges" aria-hidden="true">
                {entry.state.favorite&&<span>{t("library.favorite")}</span>}
                {entry.state.recommended&&<span>{t("library.recommended")}</span>}
                {score!=null&&<span>★ {score}</span>}
              </div>
            </div>
          </a>
        </article>;
      })}
    </div>:<div className="personal-library-empty">
      <strong>{mode==="WATCHED"?t("library.emptyWatchedTitle"):t("library.emptyPendingTitle")}</strong>
      <span>{mode==="WATCHED"?t("library.emptyWatchedCopy"):t("library.emptyPendingCopy")}</span>
      <a className="personal-library-empty-cta" href={lang === "en" ? "/en/buscar/" : "/buscar/"}>{mode==="WATCHED"?t("library.explore"):t("library.findSomething")}</a>
    </div>}

    {hasMore&&<button type="button" className="personal-library-load-more" onClick={()=>setVisible(value=>Math.min(value+PAGE_SIZE,entries.length))}>{t("library.loadMore").replace("{count}",String(entries.length-visible))}</button>}

    <style>{`
      .personal-library-view{width:100%}
      .personal-library-intro{display:flex;align-items:flex-end;justify-content:space-between;gap:1rem;padding-bottom:1.2rem;border-bottom:3px solid var(--color-brand,#f94b24)}.personal-library-title{margin:0;color:#fff;font:400 clamp(44px,12vw,84px)/.95 "Anton",Impact,"Arial Narrow",sans-serif;text-transform:uppercase}.personal-library-title span,.personal-library-title em{display:block}.personal-library-title em{font-style:normal;color:var(--color-brand,#f94b24)}@media(min-width:900px){.personal-library-title span,.personal-library-title em{display:inline}}
      .personal-library-count{margin:0;padding:8px 16px;border-radius:999px;background:#fff;color:#0a0a0c;font:700 .95rem Inter,system-ui,sans-serif;white-space:nowrap}
      
      .personal-library-grid{display:grid;margin-top:1rem;grid-template-columns:repeat(5,minmax(0,1fr));gap:clamp(3rem,5vw,5rem) clamp(.85rem,1.8vw,1.75rem)}
      .personal-library-card{min-width:0}
      .personal-library-link{display:block;overflow:hidden;border:0;border-radius:14px;background:var(--color-ink-900);color:inherit;transition:transform 280ms var(--ease-out),border-color 220ms ease,box-shadow 220ms ease}
      .personal-library-link:hover{transform:translateY(-3px);box-shadow:0 0 0 2px var(--color-brand,#f94b24)}
      .personal-library-poster{position:relative;aspect-ratio:2/3;overflow:hidden;background:var(--color-ink-800)}
      .personal-library-poster img{display:block;width:100%;height:100%;object-fit:cover;transition:transform var(--duration-slow) var(--ease-out),filter var(--duration-base) var(--ease-out)}
      .personal-library-link:hover .personal-library-poster img{transform:scale(1.035);filter:saturate(1.04)}
      .personal-library-poster::after{position:absolute;inset:0;background:linear-gradient(180deg,rgba(9,9,9,.02) 38%,rgba(9,9,9,.88) 100%);content:"";pointer-events:none}
      .personal-library-placeholder{width:100%;height:100%;background:radial-gradient(circle at 18% 18%,rgba(245,242,236,.08),transparent 38%),linear-gradient(145deg,var(--color-ink-700),var(--color-ink-950))}
      .personal-library-overlay{position:absolute;right:.7rem;bottom:.7rem;left:.7rem;z-index:2;color:var(--color-paper-50)}
      .personal-library-overlay h2{display:-webkit-box;overflow:hidden;margin:0;font:700 .86rem/1.2 Inter,system-ui,sans-serif;-webkit-box-orient:vertical;-webkit-line-clamp:2}
      .personal-library-overlay span{display:block;margin-top:.32rem;color:var(--color-paper-200);font:600 .62rem/1 var(--font-meta);letter-spacing:.09em}
      .personal-library-badges{position:absolute;top:.6rem;right:.6rem;left:.6rem;z-index:2;display:flex;flex-wrap:wrap;gap:.35rem}
      .personal-library-badges span{padding:.35rem .6rem;border-radius:999px;background:var(--color-brand,#f94b24);color:#0a0a0c;font:800 .66rem/1 Inter,system-ui,sans-serif}
      @media(max-width:900px){.personal-library-grid{grid-template-columns:repeat(3,minmax(0,1fr));gap:2.5rem .75rem}}
      @media(max-width:560px){.personal-library-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:2.5rem .7rem}.personal-library-overlay{right:.55rem;bottom:.55rem;left:.55rem}.personal-library-overlay h2{font-size:.76rem}.personal-library-overlay span{font-size:.66rem}.personal-library-badges{top:.5rem;right:.5rem;left:.5rem}.personal-library-badges span{padding:.25rem .32rem;font-size:.42rem}}
      .personal-library-status,.personal-library-empty{padding:4rem 1rem;border:1px solid var(--color-border);color:var(--color-muted-400);text-align:center}.personal-library-empty{display:grid;justify-items:center;gap:.7rem}.personal-library-empty strong{color:var(--color-paper-50);font:500 1.1rem/1.2 var(--font-body)}.personal-library-empty span{max-width:34rem;line-height:1.55}.personal-library-empty-cta,.personal-library-load-more{display:inline-flex;align-items:center;justify-content:center;min-height:48px;margin-top:.8rem;padding:0 28px;border:0;border-radius:999px;background:#fff;color:#0a0a0c;font:700 .95rem Inter,system-ui,sans-serif;cursor:pointer;transition:background .2s}.personal-library-empty-cta:hover,.personal-library-load-more:hover{background:var(--color-brand,#f94b24)}.personal-library-empty-cta:focus-visible,.personal-library-load-more:focus-visible,.personal-library-link:focus-visible{outline:2px solid #fff;outline-offset:3px}.personal-library-load-more{display:flex;margin:3rem auto 0}
    `}</style>
  </div>;
}
