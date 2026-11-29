import { useEffect, useRef, useState } from "react";
import { localizedPath, useT, type Lang } from "../../i18n";

interface Props {
  lang: Lang; animeTitle: string; poster?: string | null; formatLabel?: string;
  year?: number | null; episodes?: number | null; nextPath: string; onClose: () => void;
}
const sheetStyles = ".anime-login-overlay{position:fixed;inset:0;z-index:10000;display:flex;align-items:flex-end;justify-content:center;background:rgba(0,0,0,.62);animation:anime-login-fade 200ms ease both}.anime-login-sheet{box-sizing:border-box;width:min(100%,520px);padding:0 21px max(28px,env(safe-area-inset-bottom));border-radius:26px 26px 0 0;background:#131317;color:#f5f5f7;animation:anime-login-rise 200ms ease both;will-change:transform;touch-action:pan-x}.anime-login-handle{height:38px;display:flex;align-items:center;justify-content:center;touch-action:pan-y}.anime-login-handle span{width:44px;height:4px;border-radius:999px;background:#55555d}.anime-login-sheet h2{margin:8px 0 22px;font:750 1.7rem/1.15 Inter,system-ui,sans-serif;letter-spacing:-.04em}.anime-login-context{display:flex;align-items:center;gap:14px;min-width:0;margin-bottom:27px}.anime-login-context img,.anime-login-placeholder{width:74px;height:74px;flex:none;object-fit:cover;border-radius:13px;background:#25252b}.anime-login-context div:last-child{display:grid;gap:5px;min-width:0}.anime-login-context strong{font-size:1rem;line-height:1.25}.anime-login-context span{color:#9999a2;font-size:.85rem;line-height:1.35}.anime-login-google,.anime-login-email{display:flex;align-items:center;justify-content:center;box-sizing:border-box;width:100%;min-height:52px;border:0;border-radius:999px;text-decoration:none;font:700 .98rem/1.2 Inter,system-ui,sans-serif;cursor:pointer}.anime-login-google{background:#f2efe9;color:#09090b}.anime-login-email{margin-top:12px;background:#1f1f25;color:#f5f5f7}.anime-login-register{margin:20px 0 0;text-align:center;color:#a4a4ad;font-size:.9rem}.anime-login-register a{color:#ec4899;text-decoration:none;font-weight:700}.anime-login-error{margin:12px 0 0;color:#ff9bbd;text-align:center;font-size:.82rem}.anime-login-sheet button:focus-visible,.anime-login-sheet a:focus-visible{outline:2px solid #fff;outline-offset:3px}@keyframes anime-login-fade{from{opacity:0}to{opacity:1}}@keyframes anime-login-rise{from{transform:translateY(18px)}to{transform:translateY(0)}}@media(prefers-reduced-motion:reduce){.anime-login-overlay,.anime-login-sheet{animation:none}}@media(min-width:700px){.anime-login-sheet{margin-bottom:20px;border-radius:26px;padding-bottom:28px}}";

export default function AnimeLoginSheet({ lang, animeTitle, poster, formatLabel, year, episodes, nextPath, onClose }: Props) {
  const t = useT(lang);
  const sheetRef = useRef<HTMLDivElement>(null);
  const dragStart = useRef<number | null>(null);
  const [dragOffset, setDragOffset] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const loginUrl = localizedPath(lang, "/login/") + "?next=" + encodeURIComponent(nextPath);
  const registerUrl = loginUrl + "&mode=register";
  const details = [formatLabel || (t("login.sheet.series")), year, episodes != null ? (t("login.sheet.episodes").replace("{count}", String(episodes))) : null].filter(Boolean).join(" · ");

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    document.body.style.overflow = "hidden";
    const focusable = () => sheetRef.current?.querySelectorAll<HTMLElement>('button:not([disabled]),a[href]');
    focusable()?.[0]?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); onClose(); return; }
      if (event.key !== "Tab") return;
      const items = focusable();
      if (!items?.length) return;
      const first = items[0], last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => { document.removeEventListener("keydown", onKeyDown); document.body.style.overflow = previousOverflow; previousFocus?.focus(); };
  }, [onClose]);

  const google = async () => {
    if (busy) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/auth/oauth", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ provider: "google", next: nextPath }) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.url) throw new Error("OAUTH_FAILED");
      window.location.assign(payload.url);
    } catch {
      setError(t("login.sheet.googleError"));
      setBusy(false);
    }
  };

  return (
    <div className="anime-login-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section ref={sheetRef} className="anime-login-sheet" role="dialog" aria-modal="true" aria-labelledby="anime-login-title" style={{ transform: "translateY(" + dragOffset + "px)" }}
        onPointerDown={(event) => { if (!(event.target instanceof Element) || !event.target.closest(".anime-login-handle")) return; dragStart.current = event.clientY; event.currentTarget.setPointerCapture(event.pointerId); }}
        onPointerMove={(event) => { if (dragStart.current !== null) setDragOffset(Math.max(0, event.clientY - dragStart.current)); }}
        onPointerUp={() => { if (dragOffset > 90) onClose(); else setDragOffset(0); dragStart.current = null; }}
        onPointerCancel={() => { dragStart.current = null; setDragOffset(0); }}>
        <div className="anime-login-handle" aria-hidden="true"><span /></div>
        <h2 id="anime-login-title">{t("login.sheet.title")}</h2>
        <div className="anime-login-context">
          {poster ? <img src={poster} alt="" /> : <div className="anime-login-placeholder">BAKAZZ</div>}
          <div><strong>{animeTitle}</strong><span>{details}</span></div>
        </div>
        <button className="anime-login-google" type="button" disabled={busy} onClick={() => void google()}>{busy ? (t("login.sheet.connecting")) : (t("login.sheet.google"))}</button>
        <a className="anime-login-email" href={loginUrl}>{t("login.sheet.email")}</a>
        <p className="anime-login-register">{t("login.sheet.noAccount")} <a href={registerUrl}>{t("login.sheet.create")}</a></p>
        {error && <p className="anime-login-error" role="alert">{error}</p>}
        <style>{sheetStyles}</style>
      </section>
    </div>
  );
}
