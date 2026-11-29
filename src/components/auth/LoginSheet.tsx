import { useEffect, useRef, useState } from "react";

type Props = {
  thumb: string;
  title: string;
  subtitle: string;
  next: string;
  triggerLabel?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  lang?: "es" | "en";
};

function safeNext(value: string) {
  return value.startsWith("/") && !value.startsWith("//") && !value.includes("\\") && !value.includes("://") ? value : "/";
}

export default function LoginSheet({ thumb, title, subtitle, next, triggerLabel, open: controlledOpen, onOpenChange, lang = "es" }: Props) {
  const en = lang === "en";
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const panel = useRef<HTMLDivElement>(null);
  const startY = useRef<number | null>(null);
  const setOpen = (value: boolean) => { setInternalOpen(value); onOpenChange?.(value); };
  const destination = safeNext(next);
  const login = () => { window.location.assign((en ? "/en/login/" : "/login/") + "?next=" + encodeURIComponent(destination)); };
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const focusable = () => panel.current?.querySelectorAll<HTMLElement>('button:not([disabled]),a[href],[tabindex="0"]') ?? [];
    const first = focusable()[0];
    first?.focus();
    const keydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); setOpen(false); }
      if (event.key === "Tab") {
        const items = [...focusable()];
        if (!items.length) return;
        const firstItem = items[0], lastItem = items[items.length - 1];
        if (event.shiftKey && document.activeElement === firstItem) { event.preventDefault(); lastItem.focus(); }
        else if (!event.shiftKey && document.activeElement === lastItem) { event.preventDefault(); firstItem.focus(); }
      }
    };
    document.addEventListener("keydown", keydown);
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", keydown); document.body.style.overflow = ""; previous?.focus(); };
  }, [open]);
  return <>
    {triggerLabel && <button type="button" className="login-sheet-trigger" onClick={() => setOpen(true)}>{triggerLabel}</button>}
    {open && <div className="login-sheet-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setOpen(false); }}>
      <section className="login-sheet" ref={panel} role="dialog" aria-modal="true" aria-labelledby="login-sheet-title"
        onTouchStart={(event) => { startY.current = event.touches[0]?.clientY ?? null; }}
        onTouchEnd={(event) => { const end = event.changedTouches[0]?.clientY; if (startY.current !== null && end !== undefined && end - startY.current > 90) setOpen(false); startY.current = null; }}>
        <div className="login-sheet-handle" aria-hidden="true"/>
        <button type="button" className="login-sheet-close" aria-label={en ? "Close" : "Cerrar"} onClick={() => setOpen(false)}>×</button>
        <h2 id="login-sheet-title">{en ? "Sign in" : "Inicia sesión"}</h2>
        <div className="login-sheet-context"><img src={thumb || "/images/profile-avatar-placeholder.svg"} alt="" /><div><strong>{title}</strong><span>{subtitle}</span></div></div>
        <button type="button" className="login-sheet-google" onClick={login}>{en ? "Continue with Google" : "Continuar con Google"}</button>
        <button type="button" className="login-sheet-email" onClick={login}>{en ? "Continue with email" : "Entrar con email"}</button>
        <p>{en ? "No account yet?" : "¿No tienes cuenta?"} <a href={"/login/?next=" + encodeURIComponent(destination) + "&mode=register"}>{en ? "Create account" : "Crear cuenta"}</a></p>
      </section>
      <style>{sheetStyles}</style>
    </div>}
    <style>{triggerStyles}</style>
  </>;
}

const triggerStyles = `.login-sheet-trigger{border:0;background:none;color:var(--color-accent,#ec4899);font:inherit;font-weight:700;cursor:pointer}`;
const sheetStyles = `
.login-sheet-backdrop{position:fixed;inset:0;z-index:1000;display:flex;align-items:flex-end;justify-content:center;background:rgba(0,0,0,.68);padding-top:2rem}
.login-sheet{position:relative;width:min(100%,560px);box-sizing:border-box;padding:16px 24px 28px;border-radius:30px 30px 0 0;background:#141418;color:#f2efe9;box-shadow:0 -12px 50px rgba(0,0,0,.3);font-family:inherit}
.login-sheet-handle{width:42px;height:5px;border-radius:9px;background:#494950;margin:0 auto 26px}
.login-sheet-close{position:absolute;right:18px;top:12px;border:0;background:none;color:#aaa;font-size:25px;cursor:pointer}
.login-sheet h2{margin:0 0 22px;font-size:26px;letter-spacing:-.04em}
.login-sheet-context{display:flex;align-items:center;gap:14px;margin-bottom:28px;min-width:0}
.login-sheet-context img{width:82px;height:82px;border-radius:16px;object-fit:cover;background:#25252b}
.login-sheet-context div{display:grid;gap:4px;min-width:0}
.login-sheet-context strong{font-size:16px;line-height:1.25}
.login-sheet-context span{color:#a6a1ac;font-size:13px}
.login-sheet-google,.login-sheet-email{display:block;width:100%;min-height:60px;border:0;border-radius:999px;font:inherit;font-weight:750;font-size:16px;cursor:pointer}
.login-sheet-google{background:#f2efe9;color:#09090b}
.login-sheet-email{margin-top:12px;background:#242429;color:#f2efe9}
.login-sheet p{text-align:center;margin:22px 0 4px;color:#a6a1ac;font-size:14px}
.login-sheet p a{color:#ff4f9a;text-decoration:none;font-weight:700}
@media(min-width:600px){.login-sheet-backdrop{align-items:center}.login-sheet{border-radius:26px;max-width:500px}}
`;
