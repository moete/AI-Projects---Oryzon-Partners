import { X, FileText, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";

export interface ParsedSource {
  index: number;
  title: string;
  page?: string;
  score?: string;
  driveUrl?: string;
}

export function parseSources(raw: string): ParsedSource[] {
  const lines = raw.split("\n").filter((l) => l.trim());
  const sources: ParsedSource[] = [];
  let current: Partial<ParsedSource> | null = null;

  for (const line of lines) {
    const headerMatch = line.match(
      /\[S(\d+)\]\s*(.+?)(?:\(page\s*(\d+)\))?\s*(?:\[score:\s*([\d.]+)\])?$/
    );
    if (headerMatch) {
      if (current) sources.push(current as ParsedSource);
      current = {
        index: parseInt(headerMatch[1]),
        title: headerMatch[2].trim(),
        page: headerMatch[3] || undefined,
        score: headerMatch[4] || undefined,
      };
      continue;
    }

    const driveMatch = line.match(/📎\s*Drive:\s*(https?:\/\/\S+)/);
    if (driveMatch && current) {
      current.driveUrl = driveMatch[1];
      continue;
    }
  }
  if (current) sources.push(current as ParsedSource);

  return sources;
}

interface SourcesPanelProps {
  sources: ParsedSource[];
  onClose: () => void;
}

const SourcesPanel = ({ sources, onClose }: SourcesPanelProps) => {
  if (sources.length === 0) return null;

  return (
    <div className="flex w-80 shrink-0 flex-col border-l border-border bg-card animate-in slide-in-from-right-5 duration-200">
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <div className="flex items-center gap-2">
          <FileText size={16} className="text-secondary" />
          <h3 className="text-sm font-semibold text-foreground">
            Sources ({sources.length})
          </h3>
        </div>
        <Button
          variant="ghost"
          size="icon"
          onClick={onClose}
          className="h-7 w-7 text-muted-foreground hover:text-foreground"
        >
          <X size={14} />
        </Button>
      </div>

      <ScrollArea className="flex-1">
        <div className="space-y-3 p-4">
          {sources.map((src, i) => (
            <div
              key={i}
              className="rounded-lg border border-border bg-muted/30 p-3 transition-colors hover:border-secondary/40"
            >
              <div className="mb-1.5 flex items-center gap-2">
                <span className="inline-flex shrink-0 items-center rounded bg-secondary/20 px-1.5 py-0.5 text-[10px] font-bold text-secondary">
                  S{src.index}
                </span>
                {src.score && (
                  <span className="text-[10px] text-muted-foreground">
                    Score : {src.score}
                  </span>
                )}
              </div>

              <p className="text-xs leading-relaxed text-foreground/90">
                {src.title}
              </p>

              {src.page && (
                <p className="mt-1 text-[10px] text-muted-foreground">
                  Page {src.page}
                </p>
              )}

              {src.driveUrl && (
                <a
                  href={src.driveUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2 inline-flex items-center gap-1 text-[11px] text-secondary underline underline-offset-2 transition-colors hover:text-accent"
                >
                  <ExternalLink size={11} />
                  Ouvrir dans Drive
                </a>
              )}
            </div>
          ))}
        </div>
      </ScrollArea>
    </div>
  );
};

export default SourcesPanel;
