import {
  Plus,
  Trash2,
  MessageSquare,
  PanelLeftClose,
  PanelLeft,
  LogOut,
  FileText,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { ChatSession } from "@/hooks/use-chat-history";

interface ChatSidebarProps {
  sessions: ChatSession[];
  activeSessionId: string | null;
  username: string | null;
  onSelect: (id: string) => void;
  onNew: () => void;
  onDelete: (id: string) => void;
  onSourcesToggle: () => void;
  onClear: () => void;
  onLogout: () => void;
  sourcesOpen: boolean;
  sourcesCount: number;
  open: boolean;
  onToggle: () => void;
}

const ChatSidebar = ({
  sessions,
  activeSessionId,
  username,
  onSelect,
  onNew,
  onDelete,
  onSourcesToggle,
  onClear,
  onLogout,
  sourcesOpen,
  sourcesCount,
  open,
  onToggle,
}: ChatSidebarProps) => {
  const displayName = username?.trim() || "Utilisateur";
  const initials = displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("") || "U";

  const iconButtonClass =
    "group flex items-center rounded-lg border border-transparent text-muted-foreground transition-colors hover:bg-sidebar-accent/70 hover:text-sidebar-foreground";

  const rowClass = (active?: boolean) =>
    cn(
      iconButtonClass,
      open ? "w-full gap-3 px-3 py-2.5 text-sm font-semibold" : "mx-auto h-10 w-10 justify-center",
      active && "bg-sidebar-accent text-sidebar-foreground"
    );

  return (
    <aside
      className={cn(
        "flex h-full shrink-0 flex-col border-r border-border bg-sidebar transition-[width] duration-300 ease-out",
        open ? "w-72" : "w-20"
      )}
    >
      <div className={cn("border-b border-border py-3", open ? "space-y-3 px-3" : "space-y-2 px-2")}>
        <div className={cn("flex items-center", open ? "justify-between" : "justify-center")}>
          {open && (
            <div className="flex min-w-0 items-center">
              <img src="/brand-wordmark.png" alt="Oryzon" className="h-13 w-auto" />
            </div>
          )}
          <button
            onClick={onToggle}
            className={cn(
              "inline-flex items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-sidebar-accent/70 hover:text-sidebar-foreground",
              open ? "h-9 w-9" : "mx-auto h-10 w-10"
            )}
            aria-label={open ? "Réduire la barre latérale" : "Développer la barre latérale"}
          >
            {open ? <PanelLeftClose size={16} /> : <PanelLeft size={16} />}
          </button>
        </div>

        <button onClick={onNew} className={cn(rowClass(), "bg-secondary/15 text-sidebar-foreground hover:bg-secondary/25")}>
          <Plus size={16} className="shrink-0" />
          {open && <span className="font-semibold">Nouveau chat</span>}
        </button>
      </div>

      <div className={cn("border-b border-border px-2 py-2", !open && "flex flex-col items-center gap-1")}>
        <button className={rowClass(true)}>
          <MessageSquare size={16} className="shrink-0" />
          {open && <span>Discussions</span>}
        </button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col">
        {open ? (
          <>
            <div className="px-3 pt-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Récents</p>
            </div>
            <div className="mt-2 flex-1 overflow-y-auto scrollbar-thin px-2 pb-2">
              <div className="space-y-1">
                {sessions.length === 0 && (
                  <p className="px-2 py-6 text-center text-xs text-muted-foreground">Aucune conversation pour le moment</p>
                )}
                {sessions.map((session) => (
                  <div
                    key={session.id}
                    onClick={() => onSelect(session.id)}
                    className={cn(
                      "group flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors hover:bg-sidebar-accent/70",
                      activeSessionId === session.id && "bg-sidebar-accent text-sidebar-foreground"
                    )}
                  >
                    <MessageSquare size={14} className="shrink-0 text-muted-foreground" />
                    <span className="min-w-0 flex-1 truncate font-normal text-sidebar-foreground">{session.title}</span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDelete(session.id);
                      }}
                      className="invisible inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-destructive group-hover:visible"
                      aria-label="Supprimer la session"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </>
        ) : (
          <div className="flex-1" />
        )}
      </div>

      <div className={cn("border-t border-border p-3", open ? "space-y-3" : "flex flex-col items-center gap-2")}>
        <div className={cn("flex items-center", open ? "gap-2" : "justify-center")}>
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-secondary/20 text-xs font-semibold text-secondary">
            {initials}
          </div>
          {open && (
            <div className="min-w-0">
              <p className="truncate text-sm font-normal text-sidebar-foreground">{displayName}</p>
            </div>
          )}
        </div>

        <div className={cn("flex", open ? "flex-col gap-1" : "flex-col gap-1")}>
          <button
            onClick={onSourcesToggle}
            disabled={sourcesCount === 0}
            className={cn(
              "inline-flex items-center rounded-lg text-muted-foreground transition-colors hover:bg-sidebar-accent/70 hover:text-sidebar-foreground disabled:cursor-not-allowed disabled:opacity-40",
              open ? "h-9 w-full gap-2 px-2.5 text-sm font-semibold" : "mx-auto h-10 w-10 justify-center",
              sourcesOpen && sourcesCount > 0 && "bg-sidebar-accent text-sidebar-foreground"
            )}
          >
            <FileText size={14} className="shrink-0" />
            {open && (
              <>
                <span>Sources</span>
                {sourcesCount > 0 && (
                  <span className="ml-auto inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-secondary/20 px-1 text-[10px] font-semibold text-secondary">
                    {sourcesCount}
                  </span>
                )}
              </>
            )}
          </button>
          <button
            onClick={onClear}
            className={cn(
              "inline-flex items-center rounded-lg text-muted-foreground transition-colors hover:bg-sidebar-accent/70 hover:text-sidebar-foreground",
              open ? "h-9 w-full gap-2 px-2.5 text-sm font-semibold" : "mx-auto h-10 w-10 justify-center"
            )}
          >
            <Trash2 size={14} className="shrink-0" />
            {open && <span>Effacer</span>}
          </button>
          <button
            onClick={onLogout}
            className={cn(
              "inline-flex items-center rounded-lg bg-secondary text-secondary-foreground transition-colors hover:bg-secondary/80",
              open ? "h-9 w-full gap-2 px-2.5 text-sm font-semibold" : "mx-auto h-10 w-10 justify-center"
            )}
          >
            <LogOut size={14} className="shrink-0" />
            {open && <span>Déconnexion</span>}
          </button>
        </div>
      </div>
    </aside>
  );
};

export default ChatSidebar;
