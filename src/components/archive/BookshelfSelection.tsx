import { useMemo, useState } from "react";
import { useT, type Lang } from "../../i18n";
import type { RenCollectionItem } from "../../lib/ren-collection";

interface Props { items: RenCollectionItem[]; lang: Lang; }

export default function BookshelfSelection({ items, lang }: Props) {
  const t = useT(lang);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = useMemo(() => items.find((item) => item.animeId === selectedId) ?? null, [items, selectedId]);
  const viewLabel = t("renCollection.view");

  return (
    <div className="bookshelf">
      <div className="title-wall">
        {items.map((item, index) => {
          const active = selectedId === item.animeId;
          return (
            <span className="wall-item" key={item.animeId}>
              <button
                type="button"
                className={`wall-title${active ? " is-selected" : ""}`}
                aria-pressed={active}
                onClick={() => setSelectedId(item.animeId)}
                onPointerEnter={(event) => { if (event.pointerType === "mouse") setSelectedId(item.animeId); }}
                onFocus={() => setSelectedId(item.animeId)}
              >
                {item.title}
              </button>
              {index < items.length - 1 && <span className="wall-sep" aria-hidden="true">/</span>}
            </span>
          );
        })}
      </div>

      {selected && (
        <div className="book-preview" aria-live="polite">
          {selected.cover && <img key={selected.animeId} src={selected.cover} alt="" width="230" height="345" loading="eager" fetchPriority="high" decoding="async" />}
          <div className="book-preview-copy">
            <h3>{selected.title}</h3>
            <a href={selected.href}>{viewLabel}</a>
          </div>
        </div>
      )}

      <style>{`
        .bookshelf { --bs-brand: var(--color-brand, #f94b24); width: 100%; }
        .title-wall { font: 400 clamp(22px, 6.4vw, 34px)/1.3 "Anton", Impact, "Arial Narrow", sans-serif; text-transform: uppercase; color: #fff; }
        .wall-item { display: inline; }
        .wall-title { display: inline; margin: 0; padding: 0; border: 0; background: none; color: inherit; font: inherit; text-transform: inherit; text-align: left; cursor: pointer; transition: color .15s ease; }
        .wall-title:hover, .wall-title.is-selected { color: var(--bs-brand); }
        .wall-title.is-selected { text-decoration: underline; text-decoration-thickness: .08em; text-underline-offset: .14em; }
        .wall-title:focus-visible { outline: 2px solid #fff; outline-offset: 3px; border-radius: 2px; }
        .wall-sep { margin: 0 .35em; color: var(--bs-brand); }
        .book-preview { display: grid; grid-template-columns: minmax(6rem, 9rem) minmax(0, 1fr); align-items: center; gap: 1rem; margin-top: 2rem; padding-top: 1.5rem; border-top: 2px solid #fff; }
        .book-preview img { display: block; width: 100%; max-height: 13rem; aspect-ratio: 2/3; object-fit: cover; border-radius: 12px; }
        .book-preview-copy h3 { margin: 0 0 .75rem; color: #fff; font: 400 clamp(26px, 7vw, 40px)/1.05 "Anton", Impact, "Arial Narrow", sans-serif; text-transform: uppercase; }
        .book-preview-copy a { display: inline-flex; padding: .65rem 1.1rem; border-radius: 999px; background: #fff; color: #0a0a0c; font-size: .85rem; font-weight: 650; text-decoration: none; }
        @media (min-width: 900px) { .title-wall { font-size: clamp(30px, 3vw, 44px); } }
        @media (prefers-reduced-motion: reduce) { .wall-title { transition: none; } }
      `}</style>
    </div>
  );
}
