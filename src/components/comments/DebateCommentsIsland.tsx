import { useMemo, useState } from "react";
import CommentThread from "./CommentThread";
import { createRestAdapter } from "./rest-adapter";
import LoginSheet from "../auth/LoginSheet";
import { localizedPath, type Lang } from "../../i18n";
import type { Author } from "./lib";

type RelatedDebate = { id: string; title: string; commentCount: number };

export default function DebateCommentsIsland({ debateId, me, lang = "es", title, thumb, relatedDebates = [] }: {
  debateId: string;
  me: Author | null;
  lang?: Lang;
  title: string;
  thumb?: string | null;
  relatedDebates?: RelatedDebate[];
}) {
  const [loginOpen, setLoginOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<"comments" | "related">("comments");
  const [commentCount, setCommentCount] = useState<number | null>(null);
  const adapter = useMemo(() => createRestAdapter({
    base: "/api/community/debates/" + encodeURIComponent(debateId) + "/comments",
    params: {},
    usersEndpoint: "/api/community/users",
  }), [debateId]);
  const next = typeof window === "undefined"
    ? localizedPath(lang, "/community/debates/" + debateId + "/")
    : window.location.pathname + window.location.search;
  const hasRelated = relatedDebates.length > 0;
  const commentsLabel = lang === "en" ? "Comments" : "Comentarios";
  const relatedLabel = lang === "en" ? "You may like" : "Podría interesarte";
  return (
    <>
      <style>{`
        .debate-comment-tabs{display:flex;align-items:stretch;gap:0;border-bottom:1px solid #202024;margin:0 0 16px}
        .debate-comment-tabs button{position:relative;flex:1;min-height:44px;padding:0 12px;border:0;background:transparent;color:#929292;font:inherit;font-size:14px;cursor:pointer}
        .debate-comment-tabs button[aria-selected="true"]{color:#f5f5f5}
        .debate-comment-tabs button[aria-selected="true"]::after{content:"";position:absolute;left:10px;right:10px;bottom:0;height:2px;background:#fff}
        .debate-related-list{display:grid;gap:0}
        .debate-related-row{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:15px 2px;border-bottom:1px solid #1d1d21;color:#eee;text-decoration:none}
        .debate-related-row span{min-width:0;font-size:14px;line-height:1.4}
        .debate-related-row small{flex:none;color:#858585;font-size:12px}
        .debate-comments-panel[hidden],.debate-related-panel[hidden]{display:none}
        .debate-comments-panel .ct-root.ct-rail::before,.debate-comments-panel .ct-reply::before{display:none!important}
      `}</style>
      {hasRelated ? (
        <nav className="debate-comment-tabs" aria-label={lang === "en" ? "Debate sections" : "Secciones del debate"}>
          <button type="button" role="tab" aria-selected={activeTab === "comments"} onClick={() => setActiveTab("comments")}>
            {commentsLabel}{commentCount === null ? "" : ` ${commentCount}`}
          </button>
          <button type="button" role="tab" aria-selected={activeTab === "related"} onClick={() => setActiveTab("related")}>
            {relatedLabel}
          </button>
        </nav>
      ) : (
        <div className="debate-comment-tabs" aria-label={commentsLabel}>
          <span style={{padding:"0 12px 12px",color:"#f5f5f5",fontSize:14}}>
            {commentsLabel}{commentCount === null ? "" : ` ${commentCount}`}
          </span>
        </div>
      )}
      <div className="debate-comments-panel" role="tabpanel" hidden={activeTab !== "comments"}>
        <CommentThread
          adapter={adapter}
        look="tiktok"
          me={me}
          locale={lang}
          maxChars={1000}
          emojiDataSource={`/emoji-data/${lang}/data.json`}
          profileHref={(username) => localizedPath(lang, "/u/" + encodeURIComponent(username) + "/")}
          onRequireLogin={() => setLoginOpen(true)}
          hideTitle
          onCountChange={setCommentCount}
        />
      </div>
      {hasRelated && (
        <div className="debate-related-panel" role="tabpanel" hidden={activeTab !== "related"}>
          <div className="debate-related-list">
            {relatedDebates.map((item) => (
              <a className="debate-related-row" href={localizedPath(lang, "/community/debates/" + item.id + "/")} key={item.id}>
                <span>{item.title}</span>
                <small>{item.commentCount}</small>
              </a>
            ))}
          </div>
        </div>
      )}
      <LoginSheet
        thumb={thumb || "/images/profile-avatar-placeholder.svg"}
        title={title}
        subtitle={lang === "en" ? "Join the conversation" : "Únete a la conversación"}
        next={next}
        lang={lang}
        open={loginOpen}
        onOpenChange={setLoginOpen}
      />
    </>
  );
}
