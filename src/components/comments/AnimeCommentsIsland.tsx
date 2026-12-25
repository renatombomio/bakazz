import { useMemo, useState } from "react";
import CommentThread from "./CommentThread";
import { createRestAdapter } from "./rest-adapter";
import LoginSheet from "../auth/LoginSheet";
import { localizedPath, type Lang } from "../../i18n";
import type { Author } from "./lib";

export default function AnimeCommentsIsland({ animeId, me, lang = "es" }: {
  animeId: string;
  me: Author | null;
  lang?: Lang;
}) {
  const [loginOpen, setLoginOpen] = useState(false);
  const adapter = useMemo(() => {
    const rest = createRestAdapter({
      base: "/api/anime/comments",
      params: { animeId },
      usersEndpoint: "/api/community/users",
    });
    return {
      ...rest,
      async toggleLike(commentId: string) {
        const response = await fetch("/api/anime/comment-reactions", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ commentId, emoji: "❤️" }),
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok || !payload.ok) throw new Error(payload.error || "COMMENT_LIKE_FAILED");
        return { liked: Boolean(payload.active), count: Number(payload.count) || 0 };
      },
    };
  }, [animeId]);
  const next = typeof window === "undefined" ? localizedPath(lang, "/") : window.location.pathname + window.location.search;
  return (
    <>
      <CommentThread
        adapter={adapter}
        look="tiktok"
        me={me}
        locale={lang}
        maxChars={500}
        emojiDataSource={`/emoji-data/${lang}/data.json`}
        profileHref={(username) => localizedPath(lang, "/u/" + encodeURIComponent(username) + "/")}
        onRequireLogin={() => setLoginOpen(true)}
      />
      <LoginSheet
        thumb={me?.avatarUrl ?? "/images/profile-avatar-placeholder.svg"}
        title={lang === "en" ? "Join the conversation" : "Únete a la conversación"}
        subtitle={lang === "en" ? "Sign in to reply and comment" : "Inicia sesión para responder y comentar"}
        next={next}
        lang={lang}
        open={loginOpen}
        onOpenChange={setLoginOpen}
      />
    </>
  );
}
