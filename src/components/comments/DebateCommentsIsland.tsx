import { useMemo, useState } from "react";
import CommentThread from "./CommentThread";
import { createRestAdapter } from "./rest-adapter";
import LoginSheet from "../auth/LoginSheet";
import { localizedPath, type Lang } from "../../i18n";
import type { Author } from "./lib";

export default function DebateCommentsIsland({ debateId, me, lang = "es", title, thumb }: {
  debateId: string;
  me: Author | null;
  lang?: Lang;
  title: string;
  thumb?: string | null;
}) {
  const [loginOpen, setLoginOpen] = useState(false);
  const adapter = useMemo(() => createRestAdapter({
    base: "/api/community/debates/" + encodeURIComponent(debateId) + "/comments",
    params: {},
    usersEndpoint: "/api/community/users",
  }), [debateId]);
  const next = typeof window === "undefined"
    ? localizedPath(lang, "/community/debates/" + debateId + "/")
    : window.location.pathname + window.location.search;
  return (
    <>
      <CommentThread
        adapter={adapter}
        me={me}
        locale={lang}
        maxChars={1000}
        emojiDataSource={`/emoji-data/${lang}/data.json`}
        profileHref={(username) => localizedPath(lang, "/u/" + encodeURIComponent(username) + "/")}
        onRequireLogin={() => setLoginOpen(true)}
      />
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
