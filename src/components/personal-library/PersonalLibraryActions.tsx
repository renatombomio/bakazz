import { useEffect, useState } from "react";
import LoginSheet from "../auth/LoginSheet";
import { useT, type Lang } from "../../i18n";
import {
  addToPersonalList,
  getPersonalEntry,
  markPersonalWatched,
  removeFromPersonalLibrary,
  subscribeToPersonalLibrary,
  hydratePersonalLibrary,
  resolvePersonalLibraryAnimeId,
  isPersonalLibraryAuthBlocked,
  PersonalLibraryAuthError,
} from "../../data/personal-library";
import { localizedPath } from "../../i18n";

interface Props {
  animeId: number | string;
  lang?: Lang;
  loggedIn?: boolean;
  next?: string;
}

export default function PersonalLibraryActions({ animeId, lang = "es", loggedIn = false, next = "/" }: Props) {
  const t = useT(lang);
  const id = String(animeId);
  const [libraryId, setLibraryId] = useState(id);
  const [status, setStatus] = useState(() => getPersonalEntry(id)?.state.status ?? "NOT_IN_COLLECTION");
  const [ready, setReady] = useState(false);
  const [canSave, setCanSave] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [needsLogin, setNeedsLogin] = useState(false);

  const run = async (action: () => Promise<unknown>) => {
    if (busy || !canSave) return;
    setBusy(true);
    setError("");
    try { await action(); }
    catch (cause) {
      if (cause instanceof PersonalLibraryAuthError) setNeedsLogin(true);
      else setError(lang === "en" ? "Could not save your library changes. Try again." : "No se pudieron guardar los cambios. Inténtalo de nuevo.");
    }
    finally { setBusy(false); }
  };

  useEffect(() => {
    let active = true;
    let unsubscribe = () => undefined;
    let resolvedId = id;

    const initialize = async () => {
      if (document.body.dataset.authenticated !== "true") { setReady(true); setCanSave(false); setNeedsLogin(true); return; }
      try {
        resolvedId = await resolvePersonalLibraryAnimeId(id);
        await hydratePersonalLibrary();
        if (!active) return;
        if (isPersonalLibraryAuthBlocked()) { setNeedsLogin(true); setCanSave(false); setReady(true); return; }

        setLibraryId(resolvedId);
        const sync = () => setStatus(getPersonalEntry(resolvedId)?.state.status ?? "NOT_IN_COLLECTION");
        sync();
        unsubscribe = subscribeToPersonalLibrary(sync);
        setReady(true);
      } catch {
        if (!active) return;
        setCanSave(false);
        setError(lang === "en"
          ? "This anime could not be matched to an AniList entry, so it cannot be saved."
          : "No se ha podido identificar este anime en AniList y no se puede guardar.");
        setReady(true);
      }
    };

    void initialize();
    return () => {
      active = false;
      unsubscribe();
    };
  }, [id, lang]);

  if (!loggedIn) {
    return <div className="personal-actions">
      <LoginSheet thumb="/images/profile-avatar-placeholder.svg"
        title={lang === "en" ? "Save this anime" : "Guarda este anime"}
        subtitle={lang === "en" ? "Your anime collection" : "Tu colección de anime"}
        next={next} lang={lang} triggerLabel={lang === "en" ? "Sign in" : "Iniciar sesión"} />
      <style>{styles}</style>
    </div>;
  }

  if (!ready) {
    return (
      <div className="personal-actions">
        <span className="personal-status" role="status" aria-live="polite">{t("actions.loading")}</span>
        <style>{styles}</style>
      </div>
    );
  }

  if (needsLogin) {
    return (
      <div className="personal-actions">
        <a className="personal-login-link" href={localizedPath(lang, "/login/")} onClick={(event) => { event.preventDefault(); const next = window.location.pathname + window.location.search; window.location.assign(localizedPath(lang, "/login/") + "?next=" + encodeURIComponent(next)); }}>{t("actions.loginToSave")}</a>
        <style>{styles}</style>
      </div>
    );
  }

  if (!canSave) {
    return (
      <div className="personal-actions">
        <span className="personal-error" role="alert">{error}</span>
        <style>{styles}</style>
      </div>
    );
  }

  if (status === "WATCHED") {
    return (
      <div className="personal-actions">
        <span className="personal-status">{t("actions.watched")}</span>
        <button type="button" disabled={busy} onClick={() => void run(() => removeFromPersonalLibrary(libraryId))}>
          {t("actions.remove")}
        </button>
        {error && <span className="personal-error" role="alert">{error}</span>}
        <style>{styles}</style>
      </div>
    );
  }

  if (status === "PENDING") {
    return (
      <div className="personal-actions">
        <button type="button" className="is-active" disabled={busy} onClick={() => void run(() => markPersonalWatched(libraryId))}>
          {t("actions.markWatched")}
        </button>
        <button type="button" disabled={busy} onClick={() => void run(() => removeFromPersonalLibrary(libraryId))}>
          {t("actions.removeFromList")}
        </button>
        {error && <span className="personal-error" role="alert">{error}</span>}
        <style>{styles}</style>
      </div>
    );
  }

  return (
    <div className="personal-actions">
      <button type="button" disabled={busy} onClick={() => void run(() => addToPersonalList(libraryId))}>
        {t("actions.add")}
      </button>
      <button type="button" disabled={busy} onClick={() => void run(() => markPersonalWatched(libraryId))}>
        ✓ {lang === "en" ? "I have watched it" : "Ya lo he visto"}
      </button>
      {error && <span className="personal-error" role="alert">{error}</span>}
      <style>{styles}</style>
    </div>
  );
}

const styles = `
.personal-actions{display:flex;flex-wrap:wrap;gap:.55rem;margin-top:.9rem}
.personal-actions button,.personal-status,.personal-login-link{min-height:2.25rem;padding:.55rem .75rem;border:1px solid var(--color-border);background:transparent;color:var(--color-paper-50);font-family:var(--font-meta);font-size:.52rem;letter-spacing:.06em;text-transform:uppercase}
.personal-login-link{display:inline-flex;align-items:center;text-decoration:none;cursor:pointer}.personal-actions button{cursor:pointer;transition:background 180ms ease,color 180ms ease,border-color 180ms ease,transform 180ms ease}
.personal-actions button:disabled{cursor:wait;opacity:.55}.personal-error{flex-basis:100%;color:#f3a4b5;font-size:.72rem;line-height:1.4}.personal-actions button:hover,.personal-actions button.is-active{background:var(--color-paper-50);color:var(--color-ink-950)}
.personal-actions button:hover{transform:translateY(-1px)}
.personal-actions button:focus-visible{outline:1px solid var(--color-paper-50);outline-offset:3px}
.personal-status{display:inline-flex;align-items:center;color:var(--color-paper-200)}
@media (prefers-reduced-motion:reduce){.personal-actions button{transition:none}.personal-actions button:hover{transform:none}}
`;
