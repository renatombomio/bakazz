import { useEffect, useState } from "react";
import { localizedPath, useT, type Lang } from "../../i18n";

interface Props { lang: Lang; langHref: string; langLabel: string; showLogout?: boolean; }

const links = [
  { key: "nav.home", href: "/" },
  { key: "nav.renCollection", href: "/ren-collection/" },
  { key: "nav.search", href: "/buscar/" },
  { key: "nav.community", href: "/community/" },
  { key: "nav.profile", href: "/profile/" }
] as const;

export default function MobileMenu({ lang, langHref, langLabel, showLogout = false }: Props) {
  const t = useT(lang);
  const [open, setOpen] = useState(false);
  const [currentPath, setCurrentPath] = useState<string | null>(null);

  useEffect(() => {
    const pathname = window.location.pathname.replace(/^\/en(?=\/|$)/, "") || "/";
    setCurrentPath(pathname.replace(/\/$/, "") || "/");
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("mobile-menu-open", open);
    return () => document.documentElement.classList.remove("mobile-menu-open");
  }, [open]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className={\`mobile-nav \${open ? "is-open" : ""}\`}>
      <button
        className="mobile-toggle"
        type="button"
        aria-expanded={open}
        aria-controls="mobile-navigation"
        aria-label={open ? t("nav.closeMenu") : t("nav.openMenu")}
        onClick={() => setOpen((value) => !value)}
      >
        <span />
        <span />
      </button>

      <button
        className="mobile-backdrop"
        type="button"
        aria-label={t("nav.closeMenu")}
        tabIndex={open ? 0 : -1}
        onClick={() => setOpen(false)}
      />

      <div className="mobile-panel" id="mobile-navigation" aria-hidden={!open}>
        <nav aria-label={t("nav.mobile")}>
          {links.map((link, index) => (
            <a
              key={link.href}
              className="mobile-link"
              href={localizedPath(lang, link.href)}
              aria-current={currentPath === (link.href.replace(/\/$/, "") || "/") ? "page" : undefined}
              tabIndex={open ? 0 : -1}
              onClick={() => setOpen(false)}
              style={{ "--menu-index": index } as React.CSSProperties}
            >
              <span>{t(link.key)}</span>
            </a>
          ))}
          {showLogout && <button className="mobile-logout" type="button" tabIndex={open ? 0 : -1} onClick={async () => {
            const response = await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
            if (response.ok) window.location.href = lang === "en" ? "/en/login/" : "/login/";
          }}>{lang === "en" ? "Log out" : "Cerrar sesión"}</button>}
        </nav>
        <a className="mobile-lang" href={langHref} data-astro-reload aria-label={langLabel} tabIndex={open ? 0 : -1}>EN · ES</a>
      </div>

      <style>{\`
        .mobile-nav { position: relative; z-index: 100; display: block; }
        .mobile-toggle {
          position: relative; z-index: 3; width: 42px; height: 42px;
          display: grid; place-items: center; border: 0; border-radius: 999px;
          padding: 0; background: transparent; color: inherit; cursor: pointer;
          -webkit-tap-highlight-color: transparent; touch-action: manipulation;
        }
        .mobile-toggle span {
          position: absolute; width: 20px; height: 1.5px; border-radius: 999px;
          background: currentColor; transform-origin: center;
          transition: transform var(--duration-slow) var(--ease-out);
        }
        .mobile-toggle span:first-child { transform: translateY(-4px); }
        .mobile-toggle span:last-child { transform: translateY(4px); }
        .mobile-nav.is-open .mobile-toggle span:first-child { transform: translateY(0) rotate(45deg); }
        .mobile-nav.is-open .mobile-toggle span:last-child { transform: translateY(0) rotate(-45deg); }
        html.mobile-menu-open .mobile-nav .mobile-toggle { color: #0a0a0c; }

        .mobile-nav .mobile-backdrop {
          position: fixed; inset: 0; z-index: 0; width: 100%; height: auto;
          border: 0; padding: 0; background: rgba(0,0,0,.55);
          opacity: 0; visibility: hidden; pointer-events: none;
          transition: opacity var(--duration-base) var(--ease-out), visibility 0s linear var(--duration-base);
        }
        .mobile-nav.is-open .mobile-backdrop { opacity: 1; visibility: visible; pointer-events: auto; transition: opacity var(--duration-base) var(--ease-out), visibility 0s; }

        .mobile-nav .mobile-panel {
          position: fixed; top: 0; right: 0; bottom: 0; left: auto; z-index: 2; margin: 0; border: 0; border-radius: 0; box-shadow: none; min-height: 0; max-height: none;
          width: clamp(200px, 50vw, 360px); box-sizing: border-box;
          display: flex; flex-direction: column;
          padding: 84px 20px 28px; overflow-y: auto; overscroll-behavior: contain;
          background: var(--color-brand) !important; color: #0a0a0c !important; /* el menú siempre es del color de marca: no cambia con el modo día */
          transform: translateX(100%); visibility: hidden; pointer-events: none;
          transition: transform var(--duration-slow) var(--ease-out), visibility 0s linear var(--duration-slow);
          -webkit-overflow-scrolling: touch;
        }
        .mobile-nav.is-open .mobile-panel { transform: translateX(0); visibility: visible; pointer-events: auto; transition: transform var(--duration-slow) var(--ease-out), visibility 0s; }
        .mobile-nav .mobile-panel nav { display: flex; flex-direction: column; flex: 1; }

        .mobile-nav .mobile-panel .mobile-link {
          display: flex; align-items: center; justify-content: space-between;
          padding: 8px 0; border: 0; border-bottom: 1px solid rgba(10,10,12,.18);
          color: #0a0a0c !important; font-family: "Anton", Impact, "Arial Narrow", sans-serif; font-size: 30px; font-weight: 400;
          line-height: 1.08; letter-spacing: .015em; text-transform: uppercase; text-decoration: none;
          opacity: 0; transform: translateX(16px);
          transition: color var(--duration-fast) var(--ease-out), opacity var(--duration-slow) var(--ease-out), transform var(--duration-slow) var(--ease-out);
          transition-delay: 0ms; -webkit-tap-highlight-color: transparent;
        }
        .mobile-nav.is-open .mobile-panel .mobile-link { opacity: 1; transform: translateX(0); transition-delay: calc(70ms + (var(--menu-index) * 48ms)); }
        .mobile-nav .mobile-panel .mobile-link:hover, .mobile-nav .mobile-panel .mobile-link:focus-visible, .mobile-nav .mobile-panel .mobile-link:active { color: #0a0a0c !important; padding-left: 0; }
        .mobile-nav .mobile-panel .mobile-link[aria-current="page"] { color: #0a0a0c !important; border-bottom: 3px solid #0a0a0c; }
        .mobile-nav .mobile-panel .mobile-link[aria-current="page"]::after { content: none; }
        .mobile-nav .mobile-panel .mobile-logout { margin-top: 18px; padding: 0; border: 0; background: transparent; color: #0a0a0c; text-align: left; font: 600 14px var(--font-body); text-transform: none; cursor: pointer; }
        .mobile-nav .mobile-panel .mobile-lang { margin-top: auto; align-self: flex-start; padding: 9px 14px; border: 1px solid rgba(10,10,12,.5); border-radius: 999px; color: #0a0a0c !important; font: 700 11px var(--font-body); letter-spacing: .08em; text-decoration: none; }
        @media (min-width: 1121px) { .mobile-nav { display: none; } }
        @media (prefers-reduced-motion: reduce) {
          .mobile-toggle span, .mobile-nav .mobile-backdrop, .mobile-nav .mobile-panel, .mobile-nav .mobile-panel .mobile-link {
            transition-duration: .01ms !important; transition-delay: 0ms !important;
          }
        }
      \`}</style>
    </div>
  );
}
