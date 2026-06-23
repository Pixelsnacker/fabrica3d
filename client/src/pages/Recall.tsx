import { useCallback, useRef, useState } from "react";
import PageLayout from "@/components/PageLayout";
import { usePageMeta } from "@/hooks/usePageMeta";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import {
  RECALL_TYPE_META,
  RECALL_TYPE_ORDER,
  formatRelativeDate,
  typeMeta,
  type RecallType,
  type RecallItem,
  type RecallProject as Project,
} from "@/lib/recall";
import { ContactsView, InboxView, ProjectsView, TasksView } from "@/pages/recall/sections";
import {
  isDriveConfigured,
  loadBackupFromDrive,
  saveBackupToDrive,
} from "@/lib/googleDrive";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Brain,
  Search,
  Sparkles,
  Plus,
  Pin,
  PinOff,
  Pencil,
  Archive,
  Trash2,
  ChevronDown,
  ChevronUp,
  X,
  RefreshCw,
  MessageCircleQuestion,
  FolderKanban,
  Database,
  Download,
  Upload,
  Cloud,
  CloudDownload,
  Loader2,
  Lightbulb,
  Inbox,
  ListTodo,
  Users,
  Mic,
  MicOff,
  Paperclip,
  FileText,
  Notebook,
} from "lucide-react";

type TabKey = "capture" | "inbox" | "tasks" | "contacts" | "projects";

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate()
  ).padStart(2, "0")}`;
};

/** Liest eine Datei als reinen Base64-String (ohne data:-Präfix). */
function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result);
      const comma = result.indexOf(",");
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error("Datei konnte nicht gelesen werden."));
    reader.readAsDataURL(file);
  });
}

/** Spracheingabe über die Web-Speech-API (sofern der Browser sie unterstützt). */
function useVoiceInput(onText: (t: string) => void) {
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<any>(null);
  const SR =
    typeof window !== "undefined"
      ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
      : undefined;
  const supported = Boolean(SR);

  const toggle = () => {
    if (!supported) return;
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const rec = new SR();
    rec.lang = "de-DE";
    rec.interimResults = false;
    rec.continuous = true;
    rec.onresult = (event: any) => {
      let transcript = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        transcript += event.results[i][0].transcript;
      }
      if (transcript.trim()) onText(transcript.trim());
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    recognitionRef.current = rec;
    rec.start();
    setListening(true);
  };

  return { supported, listening, toggle };
}

// ---------------------------------------------------------------------------
// Seite mit Login-Gate
// ---------------------------------------------------------------------------
export default function RecallPage() {
  usePageMeta({
    titleDe: "Recall – Projektgedächtnis",
    titleEn: "Recall – Project Memory",
    descriptionDe:
      "Dein semantisches Projektgedächtnis für 3D-Druck & Fertigung: schnell erfassen, KI sortiert ein, semantisch wiederfinden.",
    descriptionEn:
      "Your semantic project memory for 3D printing & manufacturing: capture fast, AI sorts it, find it semantically.",
  });

  const { user, loading } = useAuth({ redirectOnUnauthenticated: true });

  return (
    <PageLayout className="bg-[var(--fabrica-gray)]">
      {loading || !user ? (
        <div className="flex min-h-[60vh] items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <RecallApp />
      )}
    </PageLayout>
  );
}

// ---------------------------------------------------------------------------
// Hauptanwendung
// ---------------------------------------------------------------------------
function RecallApp() {
  const utils = trpc.useUtils();

  const [tab, setTab] = useState<TabKey>("capture");
  const [activeType, setActiveType] = useState<RecallType | "all">("all");
  const [projectFilter, setProjectFilter] = useState<number | null>(null);

  const [searchInput, setSearchInput] = useState("");
  const [searchResults, setSearchResults] = useState<RecallItem[] | null>(null);

  const [editItem, setEditItem] = useState<RecallItem | null>(null);
  const [askOpen, setAskOpen] = useState(false);
  const [projectsOpen, setProjectsOpen] = useState(false);

  const stats = trpc.recall.stats.useQuery();
  const projectsQuery = trpc.recall.projects.list.useQuery();
  const itemsQuery = trpc.recall.items.list.useQuery({
    type: activeType === "all" ? undefined : activeType,
    projectId: projectFilter,
  });
  const resurfaceQuery = trpc.recall.resurface.useQuery(
    { count: 3 },
    { staleTime: Infinity, refetchOnWindowFocus: false }
  );

  const searchMutation = trpc.recall.search.useMutation();

  const invalidateAll = useCallback(() => {
    utils.recall.items.list.invalidate();
    utils.recall.stats.invalidate();
    utils.recall.resurface.invalidate();
  }, [utils]);

  const runSearch = useCallback(async () => {
    const q = searchInput.trim();
    if (!q) {
      setSearchResults(null);
      return;
    }
    try {
      const res = await searchMutation.mutateAsync({
        query: q,
        type: activeType === "all" ? undefined : activeType,
        projectId: projectFilter,
      });
      setSearchResults(res as RecallItem[]);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Suche fehlgeschlagen.");
    }
  }, [searchInput, activeType, projectFilter, searchMutation]);

  const clearSearch = () => {
    setSearchInput("");
    setSearchResults(null);
  };

  const projects = (projectsQuery.data ?? []) as Project[];
  const items = (searchResults ?? (itemsQuery.data ?? [])) as RecallItem[];
  const isSearching = searchResults !== null;

  const projectName = useCallback(
    (id: number | null) => projects.find(p => p.id === id)?.name ?? null,
    [projects]
  );

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      {/* Kopf */}
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-[var(--fabrica-red)] p-2.5 text-white">
            <Brain className="h-7 w-7" />
          </div>
          <div>
            <h1 className="text-2xl font-bold leading-tight">Recall</h1>
            <p className="text-sm text-muted-foreground">
              Dein Projektgedächtnis für 3D-Druck &amp; Fertigung – einfach
              reinschreiben, KI sortiert ein, semantisch wiederfinden.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" className="gap-2" onClick={() => setAskOpen(true)}>
            <MessageCircleQuestion className="h-4 w-4" /> Fragen
          </Button>
          <Button variant="outline" size="sm" className="gap-2" onClick={() => setProjectsOpen(true)}>
            <FolderKanban className="h-4 w-4" /> Projekte
          </Button>
          <BackupMenu onImported={invalidateAll} />
        </div>
      </div>

      <TabBar tab={tab} setTab={setTab} stats={stats.data} />

      {tab === "inbox" && <InboxView />}
      {tab === "tasks" && <TasksView projects={projects} />}
      {tab === "contacts" && <ContactsView />}
      {tab === "projects" && <ProjectsView projects={projects} />}

      {tab === "capture" && (
        <>
      {/* Quick-Capture */}
      <QuickCapture projects={projects} onSaved={invalidateAll} />

      {/* Wieder-Auftauchen */}
      <ResurfaceStrip
        items={(resurfaceQuery.data ?? []) as RecallItem[]}
        onRefresh={() => resurfaceQuery.refetch()}
        refreshing={resurfaceQuery.isFetching}
        projectName={projectName}
        onEdit={setEditItem}
      />

      {/* Suche */}
      <div className="mb-4 mt-6 flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={searchInput}
            onChange={e => setSearchInput(e.target.value)}
            onKeyDown={e => {
              if (e.key === "Enter") runSearch();
              if (e.key === "Escape") clearSearch();
            }}
            placeholder="Semantisch suchen … z. B. Warping bei großen Onyx-Teilen"
            className="pl-9 pr-9"
          />
          {searchInput && (
            <button
              onClick={clearSearch}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:bg-accent"
              title="Suche leeren"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
        <Button onClick={runSearch} disabled={searchMutation.isPending} className="gap-2">
          {searchMutation.isPending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Sparkles className="h-4 w-4" />
          )}
          Suchen
        </Button>
      </div>

      {/* Filter-Chips */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <FilterChip
          active={activeType === "all"}
          onClick={() => setActiveType("all")}
          label="Alle"
          count={stats.data?.total}
        />
        {RECALL_TYPE_ORDER.map(t => {
          const Icon = RECALL_TYPE_META[t].icon;
          return (
            <FilterChip
              key={t}
              active={activeType === t}
              onClick={() => setActiveType(t)}
              label={RECALL_TYPE_META[t].label}
              count={stats.data?.byType?.[t]}
              icon={<Icon className="h-3.5 w-3.5" />}
            />
          );
        })}
        {projects.length > 0 && (
          <Select
            value={projectFilter == null ? "all" : String(projectFilter)}
            onValueChange={v => setProjectFilter(v === "all" ? null : Number(v))}
          >
            <SelectTrigger className="ml-auto h-8 w-[180px]">
              <SelectValue placeholder="Projekt" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Alle Projekte</SelectItem>
              {projects.map(p => (
                <SelectItem key={p.id} value={String(p.id)}>
                  {p.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>

      {/* Suchstatus */}
      {isSearching && (
        <div className="mb-3 flex items-center justify-between rounded-md border border-dashed bg-background px-3 py-2 text-sm text-muted-foreground">
          <span>
            {items.length} Treffer für „<strong>{searchInput}</strong>" (semantisch sortiert)
          </span>
          <button onClick={clearSearch} className="text-foreground underline-offset-2 hover:underline">
            Suche aufheben
          </button>
        </div>
      )}

      {/* Liste */}
      {itemsQuery.isLoading && !isSearching ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : items.length === 0 ? (
        <EmptyState searching={isSearching} />
      ) : (
        <div className="space-y-3">
          {items.map(item => (
            <ItemCard
              key={item.id}
              item={item}
              projectName={projectName(item.projectId)}
              onChanged={invalidateAll}
              onEdit={() => setEditItem(item)}
            />
          ))}
        </div>
      )}
        </>
      )}

      {/* Dialoge */}
      {editItem && (
        <EditDialog
          item={editItem}
          projects={projects}
          onClose={() => setEditItem(null)}
          onSaved={() => {
            setEditItem(null);
            invalidateAll();
          }}
        />
      )}
      <AskDialog open={askOpen} onOpenChange={setAskOpen} onEdit={setEditItem} projectName={projectName} />
      <ProjectsDialog
        open={projectsOpen}
        onOpenChange={setProjectsOpen}
        projects={projects}
        onChanged={() => {
          utils.recall.projects.list.invalidate();
          utils.recall.stats.invalidate();
        }}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Quick-Capture
// ---------------------------------------------------------------------------
function QuickCapture({ projects, onSaved }: { projects: Project[]; onSaved: () => void }) {
  const [text, setText] = useState("");
  const [typeHint, setTypeHint] = useState<"auto" | RecallType>("auto");
  const [projectId, setProjectId] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const create = trpc.recall.items.create.useMutation();
  const upload = trpc.recall.items.upload.useMutation();
  const voice = useVoiceInput(t => setText(prev => (prev ? prev + " " : "") + t));

  const submit = async () => {
    const content = text.trim();
    if (!content) return;
    try {
      await create.mutateAsync({
        content,
        typeHint: typeHint === "auto" ? undefined : typeHint,
        projectId,
      });
      setText("");
      onSaved();
      toast.success("Gespeichert – die KI hat es einsortiert.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Speichern fehlgeschlagen.");
    }
  };

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    try {
      for (const file of Array.from(files)) {
        const dataBase64 = await fileToBase64(file);
        await upload.mutateAsync({
          fileName: file.name,
          mimeType: file.type || "application/octet-stream",
          dataBase64,
          note: text.trim() || undefined,
          projectId,
        });
      }
      setText("");
      onSaved();
      toast.success(`${files.length} Datei(en) reingeworfen – landen in der Inbox.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Upload fehlgeschlagen.");
    } finally {
      setUploading(false);
    }
  };

  return (
    <Card
      className={`border-2 shadow-sm transition ${
        dragOver ? "border-[var(--fabrica-red)] bg-[var(--fabrica-red)]/5" : "border-[var(--fabrica-red)]/20"
      }`}
      onDragOver={e => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={e => {
        e.preventDefault();
        setDragOver(false);
        handleFiles(e.dataTransfer.files);
      }}
    >
      <CardContent className="space-y-3 p-4">
        <Textarea
          value={text}
          onChange={e => setText(e.target.value)}
          onKeyDown={e => {
            if ((e.metaKey || e.ctrlKey) && e.key === "Enter") submit();
          }}
          placeholder="Einfach reinwerfen – Text, Sprache oder Datei per Drag & Drop. Egal wie roh. Z. B. Mark Two: Onyx + Glasfaser, 0,1 mm, Halterung hält jetzt, vorher gebrochen."
          className="min-h-[90px] resize-y border-0 bg-muted/40 text-base focus-visible:ring-1"
        />
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileRef}
            type="file"
            multiple
            className="hidden"
            onChange={e => {
              handleFiles(e.target.files);
              e.target.value = "";
            }}
          />
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="h-9 w-9"
            title="Datei anhängen"
            onClick={() => fileRef.current?.click()}
            disabled={uploading}
          >
            {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Paperclip className="h-4 w-4" />}
          </Button>
          {voice.supported && (
            <Button
              type="button"
              variant={voice.listening ? "default" : "outline"}
              size="icon"
              className="h-9 w-9"
              title={voice.listening ? "Aufnahme stoppen" : "Sprachnotiz"}
              onClick={voice.toggle}
            >
              {voice.listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </Button>
          )}
          <Select value={typeHint} onValueChange={v => setTypeHint(v as "auto" | RecallType)}>
            <SelectTrigger className="h-9 w-[200px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="auto">
                <span className="flex items-center gap-2">
                  <Sparkles className="h-3.5 w-3.5" /> KI sortiert automatisch
                </span>
              </SelectItem>
              {RECALL_TYPE_ORDER.map(t => (
                <SelectItem key={t} value={t}>
                  {RECALL_TYPE_META[t].label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {projects.length > 0 && (
            <Select
              value={projectId == null ? "none" : String(projectId)}
              onValueChange={v => setProjectId(v === "none" ? null : Number(v))}
            >
              <SelectTrigger className="h-9 w-[180px]">
                <SelectValue placeholder="Kein Projekt" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Kein Projekt</SelectItem>
                {projects.map(p => (
                  <SelectItem key={p.id} value={String(p.id)}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          <div className="ml-auto flex items-center gap-2">
            <span className="hidden text-xs text-muted-foreground sm:inline">⌘/Strg + Enter</span>
            <Button onClick={submit} disabled={create.isPending || !text.trim()} className="gap-2">
              {create.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Plus className="h-4 w-4" />
              )}
              Festhalten
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Wieder-Auftauchen
// ---------------------------------------------------------------------------
function ResurfaceStrip({
  items,
  onRefresh,
  refreshing,
  projectName,
  onEdit,
}: {
  items: RecallItem[];
  onRefresh: () => void;
  refreshing: boolean;
  projectName: (id: number | null) => string | null;
  onEdit: (i: RecallItem) => void;
}) {
  if (items.length === 0) return null;
  return (
    <div className="mt-6 rounded-lg border bg-background p-4">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <Lightbulb className="h-4 w-4 text-amber-500" />
          Taucht wieder auf
          <span className="font-normal text-muted-foreground">– damit nichts vergessen geht</span>
        </div>
        <button
          onClick={onRefresh}
          className="flex items-center gap-1.5 rounded px-2 py-1 text-xs text-muted-foreground hover:bg-accent"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} /> Andere zeigen
        </button>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {items.map(item => {
          const meta = typeMeta(item.type);
          const Icon = meta.icon;
          return (
            <button
              key={item.id}
              onClick={() => onEdit(item)}
              className="rounded-md border bg-muted/30 p-3 text-left transition hover:bg-muted/60"
            >
              <div className="mb-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                <Icon className="h-3.5 w-3.5" />
                {meta.label}
                {projectName(item.projectId) && <span>· {projectName(item.projectId)}</span>}
              </div>
              <div className="line-clamp-1 text-sm font-medium">{item.title || "Notiz"}</div>
              <div className="line-clamp-2 text-xs text-muted-foreground">
                {item.summary || item.content}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Tab-Navigation
// ---------------------------------------------------------------------------
type StatsData = {
  total: number;
  byType: Record<string, number>;
  inbox: number;
  projects: number;
  openTasks: number;
};

function TabBar({
  tab,
  setTab,
  stats,
}: {
  tab: TabKey;
  setTab: (t: TabKey) => void;
  stats?: StatsData;
}) {
  const tabs: Array<{ key: TabKey; label: string; icon: React.ReactNode; badge?: number }> = [
    { key: "capture", label: "Aufnehmen", icon: <Notebook className="h-4 w-4" /> },
    { key: "inbox", label: "Inbox", icon: <Inbox className="h-4 w-4" />, badge: stats?.inbox },
    { key: "tasks", label: "Aufgaben", icon: <ListTodo className="h-4 w-4" />, badge: stats?.openTasks },
    { key: "projects", label: "Projekte", icon: <FolderKanban className="h-4 w-4" />, badge: stats?.projects },
    { key: "contacts", label: "Kontakte", icon: <Users className="h-4 w-4" /> },
  ];
  return (
    <div className="mb-5 flex flex-wrap gap-1 border-b">
      {tabs.map(t => (
        <button
          key={t.key}
          onClick={() => setTab(t.key)}
          className={`-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-medium transition ${
            tab === t.key
              ? "border-[var(--fabrica-red)] text-[var(--fabrica-red)]"
              : "border-transparent text-muted-foreground hover:text-foreground"
          }`}
        >
          {t.icon}
          {t.label}
          {typeof t.badge === "number" && t.badge > 0 && (
            <span
              className={`rounded-full px-1.5 text-xs ${
                t.key === "inbox"
                  ? "bg-[var(--fabrica-red)] text-white"
                  : "bg-muted text-muted-foreground"
              }`}
            >
              {t.badge}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Filter-Chip
// ---------------------------------------------------------------------------
function FilterChip({
  active,
  onClick,
  label,
  count,
  icon,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  count?: number;
  icon?: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition ${
        active
          ? "border-[var(--fabrica-red)] bg-[var(--fabrica-red)] text-white"
          : "border-border bg-background hover:bg-accent"
      }`}
    >
      {icon}
      {label}
      {typeof count === "number" && (
        <span className={`text-xs ${active ? "text-white/80" : "text-muted-foreground"}`}>
          {count}
        </span>
      )}
    </button>
  );
}

// ---------------------------------------------------------------------------
// Einzelne Erinnerungs-Karte
// ---------------------------------------------------------------------------
function ItemCard({
  item,
  projectName,
  onChanged,
  onEdit,
}: {
  item: RecallItem;
  projectName: string | null;
  onChanged: () => void;
  onEdit: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const meta = typeMeta(item.type);
  const Icon = meta.icon;

  const setPinned = trpc.recall.items.setPinned.useMutation();
  const setArchived = trpc.recall.items.setArchived.useMutation();
  const del = trpc.recall.items.delete.useMutation();

  const metaEntries = item.meta ? Object.entries(item.meta).filter(([, v]) => v != null && String(v).trim()) : [];

  return (
    <Card className="overflow-hidden">
      <div className="flex">
        <div className={`w-1.5 shrink-0 ${meta.accent}`} />
        <CardContent className="flex-1 p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 ${meta.badgeClass}`}>
                  <Icon className="h-3 w-3" /> {meta.label}
                </span>
                {projectName && (
                  <Badge variant="outline" className="font-normal">
                    {projectName}
                  </Badge>
                )}
                <span>{formatRelativeDate(item.createdAt)}</span>
                {typeof item.score === "number" && (
                  <span className="text-[var(--fabrica-red)]">
                    {Math.round(item.score * 100)}% passend
                  </span>
                )}
              </div>
              <h3 className="font-semibold leading-snug">{item.title || "Notiz"}</h3>
              <p className="mt-0.5 text-sm text-muted-foreground">
                {item.summary || item.content.slice(0, 160)}
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-0.5">
              <IconBtn
                title={item.pinned ? "Loslösen" : "Anheften"}
                onClick={() =>
                  setPinned.mutate(
                    { id: item.id, pinned: !item.pinned },
                    { onSuccess: onChanged }
                  )
                }
              >
                {item.pinned ? (
                  <PinOff className="h-4 w-4" />
                ) : (
                  <Pin className="h-4 w-4" />
                )}
              </IconBtn>
              <IconBtn title="Bearbeiten" onClick={onEdit}>
                <Pencil className="h-4 w-4" />
              </IconBtn>
              <IconBtn
                title="Archivieren"
                onClick={() =>
                  setArchived.mutate(
                    { id: item.id, archived: true },
                    {
                      onSuccess: () => {
                        toast.success("Archiviert.");
                        onChanged();
                      },
                    }
                  )
                }
              >
                <Archive className="h-4 w-4" />
              </IconBtn>
              <IconBtn
                title="Löschen"
                destructive
                onClick={() => {
                  if (!confirm("Diese Erinnerung endgültig löschen?")) return;
                  del.mutate(
                    { id: item.id },
                    {
                      onSuccess: () => {
                        toast.success("Gelöscht.");
                        onChanged();
                      },
                    }
                  );
                }}
              >
                <Trash2 className="h-4 w-4" />
              </IconBtn>
            </div>
          </div>

          {/* Tags */}
          {item.tags && item.tags.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {item.tags.map(tag => (
                <span key={tag} className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                  #{tag}
                </span>
              ))}
            </div>
          )}

          {/* Aufklappen */}
          {(item.content.length > 160 || metaEntries.length > 0) && (
            <button
              onClick={() => setExpanded(e => !e)}
              className="mt-2 flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
            >
              {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              {expanded ? "Weniger" : "Details"}
            </button>
          )}

          {expanded && (
            <div className="mt-2 space-y-3 border-t pt-3">
              <p className="whitespace-pre-wrap text-sm">{item.content}</p>
              {metaEntries.length > 0 && (
                <div className="grid grid-cols-2 gap-x-4 gap-y-1 rounded-md bg-muted/40 p-3 text-sm sm:grid-cols-3">
                  {metaEntries.map(([k, v]) => (
                    <div key={k}>
                      <div className="text-xs uppercase tracking-wide text-muted-foreground">{k}</div>
                      <div className="font-medium">{String(v)}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </CardContent>
      </div>
    </Card>
  );
}

function IconBtn({
  children,
  onClick,
  title,
  destructive,
}: {
  children: React.ReactNode;
  onClick: () => void;
  title: string;
  destructive?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      title={title}
      className={`rounded p-1.5 ${
        destructive
          ? "text-destructive hover:bg-destructive/10"
          : "text-muted-foreground hover:bg-accent"
      }`}
    >
      {children}
    </button>
  );
}

function EmptyState({ searching }: { searching: boolean }) {
  return (
    <div className="rounded-lg border border-dashed py-16 text-center">
      <Brain className="mx-auto mb-3 h-10 w-10 text-muted-foreground/50" />
      <p className="text-sm text-muted-foreground">
        {searching
          ? "Keine passenden Erinnerungen gefunden."
          : "Noch nichts festgehalten. Schreib oben einfach drauflos – der Rest passiert automatisch."}
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Bearbeiten-Dialog
// ---------------------------------------------------------------------------
function EditDialog({
  item,
  projects,
  onClose,
  onSaved,
}: {
  item: RecallItem;
  projects: Project[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [title, setTitle] = useState(item.title ?? "");
  const [content, setContent] = useState(item.content);
  const [type, setType] = useState<RecallType>(item.type as RecallType);
  const [projectId, setProjectId] = useState<number | null>(item.projectId);
  const [tags, setTags] = useState((item.tags ?? []).join(", "));
  const update = trpc.recall.items.update.useMutation();

  const save = async () => {
    try {
      await update.mutateAsync({
        id: item.id,
        title: title.trim(),
        content: content.trim(),
        type,
        projectId,
        tags: tags
          .split(",")
          .map(t => t.trim().toLowerCase())
          .filter(Boolean),
      });
      toast.success("Aktualisiert.");
      onSaved();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Speichern fehlgeschlagen.");
    }
  };

  return (
    <Dialog open onOpenChange={v => !v && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Erinnerung bearbeiten</DialogTitle>
          <DialogDescription>
            Tags und Inhalt anpassen. Der Suchindex wird automatisch aktualisiert.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label>Titel</Label>
            <Input value={title} onChange={e => setTitle(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Inhalt</Label>
            <Textarea
              value={content}
              onChange={e => setContent(e.target.value)}
              className="min-h-[120px]"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Typ</Label>
              <Select value={type} onValueChange={v => setType(v as RecallType)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {RECALL_TYPE_ORDER.map(t => (
                    <SelectItem key={t} value={t}>
                      {RECALL_TYPE_META[t].label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Projekt</Label>
              <Select
                value={projectId == null ? "none" : String(projectId)}
                onValueChange={v => setProjectId(v === "none" ? null : Number(v))}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Kein Projekt</SelectItem>
                  {projects.map(p => (
                    <SelectItem key={p.id} value={String(p.id)}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Tags (Komma-getrennt)</Label>
            <Input value={tags} onChange={e => setTags(e.target.value)} placeholder="z. B. warping, onyx, mark-two" />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Abbrechen
          </Button>
          <Button onClick={save} disabled={update.isPending || !content.trim()} className="gap-2">
            {update.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            Speichern
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Fragen-Dialog (RAG)
// ---------------------------------------------------------------------------
function AskDialog({
  open,
  onOpenChange,
  onEdit,
  projectName,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onEdit: (i: RecallItem) => void;
  projectName: (id: number | null) => string | null;
}) {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<string | null>(null);
  const [sources, setSources] = useState<RecallItem[]>([]);
  const ask = trpc.recall.ask.useMutation();

  const run = async () => {
    const q = question.trim();
    if (!q) return;
    setAnswer(null);
    try {
      const res = await ask.mutateAsync({ question: q });
      setAnswer(res.answer);
      setSources(res.sources as RecallItem[]);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Anfrage fehlgeschlagen.");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <MessageCircleQuestion className="h-5 w-5 text-[var(--fabrica-red)]" />
            Dein Gedächtnis fragen
          </DialogTitle>
          <DialogDescription>
            Frag in natürlicher Sprache – die Antwort kommt aus deinen eigenen Erinnerungen.
          </DialogDescription>
        </DialogHeader>

        <div className="flex gap-2">
          <Input
            value={question}
            onChange={e => setQuestion(e.target.value)}
            onKeyDown={e => e.key === "Enter" && run()}
            placeholder="z. B. Welche Düse für Endlosfaser? – oder – Wo habe ich PA12 günstig bekommen?"
          />
          <Button onClick={run} disabled={ask.isPending} className="gap-2">
            {ask.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            Fragen
          </Button>
        </div>

        {answer && (
          <div className="mt-2 space-y-4">
            <div className="rounded-lg border bg-muted/40 p-4 text-sm leading-relaxed whitespace-pre-wrap">
              {answer}
            </div>
            {sources.length > 0 && (
              <div>
                <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Quellen
                </div>
                <div className="space-y-2">
                  {sources.map(s => {
                    const meta = typeMeta(s.type);
                    const Icon = meta.icon;
                    return (
                      <button
                        key={s.id}
                        onClick={() => {
                          onEdit(s);
                          onOpenChange(false);
                        }}
                        className="flex w-full items-start gap-2 rounded-md border p-2 text-left text-sm hover:bg-accent"
                      >
                        <Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                        <span className="min-w-0">
                          <span className="font-medium">#{s.id} · {s.title || "Notiz"}</span>
                          {projectName(s.projectId) && (
                            <span className="text-muted-foreground"> · {projectName(s.projectId)}</span>
                          )}
                          <span className="line-clamp-1 text-xs text-muted-foreground">
                            {s.summary || s.content}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Projekte-Dialog
// ---------------------------------------------------------------------------
function ProjectsDialog({
  open,
  onOpenChange,
  projects,
  onChanged,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  projects: Project[];
  onChanged: () => void;
}) {
  const [name, setName] = useState("");
  const create = trpc.recall.projects.create.useMutation();
  const del = trpc.recall.projects.delete.useMutation();

  const add = async () => {
    const n = name.trim();
    if (!n) return;
    await create.mutateAsync({ name: n });
    setName("");
    onChanged();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Projekte</DialogTitle>
          <DialogDescription>
            Bündle deine Erinnerungen nach Projekt oder Kunde.
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-64 space-y-2 overflow-auto">
          {projects.length === 0 && (
            <p className="text-sm text-muted-foreground">Noch keine Projekte angelegt.</p>
          )}
          {projects.map(p => (
            <div key={p.id} className="flex items-center justify-between gap-2 rounded-md border p-2">
              <span className="font-medium">{p.name}</span>
              <button
                className="rounded p-1.5 text-destructive hover:bg-destructive/10"
                title="Projekt löschen (Erinnerungen bleiben erhalten)"
                onClick={() => {
                  if (!confirm(`Projekt „${p.name}" löschen? Die Erinnerungen bleiben erhalten.`)) return;
                  del.mutate({ id: p.id }, { onSuccess: onChanged });
                }}
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>

        <div className="flex gap-2 border-t pt-4">
          <Input
            value={name}
            onChange={e => setName(e.target.value)}
            onKeyDown={e => e.key === "Enter" && add()}
            placeholder="Neues Projekt … z. B. Kunde Müller GmbH"
          />
          <Button onClick={add} disabled={create.isPending || !name.trim()} className="gap-2">
            <Plus className="h-4 w-4" /> Anlegen
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Backup-Menü (Datei + Google Drive)
// ---------------------------------------------------------------------------
function BackupMenu({ onImported }: { onImported: () => void }) {
  const utils = trpc.useUtils();
  const fileRef = useRef<HTMLInputElement>(null);
  const importMutation = trpc.recall.backup.import.useMutation();
  const [busy, setBusy] = useState<null | "drive-save" | "drive-load">(null);

  const getExport = () => utils.recall.backup.export.fetch();

  const downloadFile = async () => {
    try {
      const data = await getExport();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `recall-backup-${today()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success("Backup als Datei gespeichert.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Export fehlgeschlagen.");
    }
  };

  const importFromText = async (text: string) => {
    const parsed = JSON.parse(text);
    const res = await importMutation.mutateAsync(parsed);
    onImported();
    utils.recall.projects.list.invalidate();
    toast.success(`Wiederhergestellt: ${res.items} Erinnerungen, ${res.projects} Projekte.`);
  };

  const onFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        await importFromText(String(reader.result));
      } catch {
        toast.error("Datei konnte nicht gelesen werden.");
      }
    };
    reader.readAsText(file);
  };

  const driveSave = async () => {
    setBusy("drive-save");
    try {
      const data = await getExport();
      await saveBackupToDrive(JSON.stringify(data));
      toast.success("Auf Google Drive gesichert.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Google-Drive-Sicherung fehlgeschlagen.");
    } finally {
      setBusy(null);
    }
  };

  const driveLoad = async () => {
    setBusy("drive-load");
    try {
      const text = await loadBackupFromDrive();
      if (!text) {
        toast.info("Auf Google Drive liegt noch kein Backup.");
        return;
      }
      await importFromText(text);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Laden von Google Drive fehlgeschlagen.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm" className="gap-2">
            <Database className="h-4 w-4" /> Backup
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60">
          <DropdownMenuItem onClick={downloadFile}>
            <Download className="mr-2 h-4 w-4" /> Als Datei sichern
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => fileRef.current?.click()}>
            <Upload className="mr-2 h-4 w-4" /> Aus Datei wiederherstellen
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          {isDriveConfigured() ? (
            <>
              <DropdownMenuItem onClick={driveSave} disabled={busy !== null}>
                {busy === "drive-save" ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <Cloud className="mr-2 h-4 w-4" />
                )}
                Auf Google Drive sichern
              </DropdownMenuItem>
              <DropdownMenuItem onClick={driveLoad} disabled={busy !== null}>
                {busy === "drive-load" ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <CloudDownload className="mr-2 h-4 w-4" />
                )}
                Von Google Drive laden
              </DropdownMenuItem>
            </>
          ) : (
            <DropdownMenuItem disabled className="text-xs">
              <Cloud className="mr-2 h-4 w-4" /> Google Drive: nicht konfiguriert
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={e => {
          const f = e.target.files?.[0];
          if (f) onFile(f);
          e.target.value = "";
        }}
      />
    </>
  );
}
