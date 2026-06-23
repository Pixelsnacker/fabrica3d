import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import {
  CONTACT_KIND_LABEL,
  PROJECT_STATUS_LABEL,
  PROJECT_STATUS_ORDER,
  formatRelativeDate,
  typeMeta,
  type ContactKind,
  type RecallContact,
  type RecallItem,
  type RecallProject,
  type RecallTask,
} from "@/lib/recall";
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
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Inbox,
  Sparkles,
  Loader2,
  Check,
  Plus,
  Trash2,
  CheckCircle2,
  Circle,
  CalendarClock,
  Building2,
  Truck,
  User,
  FolderKanban,
  MessageCircle,
  FileText,
  AlertTriangle,
  HelpCircle,
  ArrowRight,
  ChevronLeft,
} from "lucide-react";

const todayStr = () => new Date().toISOString().slice(0, 10);

// ===========================================================================
// INBOX – alles Neue landet hier, KI hilft beim Einsortieren
// ===========================================================================
export function InboxView() {
  const utils = trpc.useUtils();
  const inbox = trpc.recall.inbox.useQuery();
  const projects = (trpc.recall.projects.list.useQuery().data ?? []) as RecallProject[];
  const items = (inbox.data ?? []) as RecallItem[];

  const refresh = () => {
    utils.recall.inbox.invalidate();
    utils.recall.items.list.invalidate();
    utils.recall.stats.invalidate();
    utils.recall.tasks.list.invalidate();
    utils.recall.projects.list.invalidate();
  };

  if (inbox.isLoading) {
    return <Centered><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></Centered>;
  }

  if (items.length === 0) {
    return (
      <div className="rounded-lg border border-dashed py-16 text-center">
        <Inbox className="mx-auto mb-3 h-10 w-10 text-muted-foreground/50" />
        <p className="text-sm text-muted-foreground">
          Inbox leer – alles einsortiert. Stark.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        {items.length} Eintrag/Einträge warten. Lass die KI vorschlagen, wohin sie gehören – du bestätigst nur.
      </p>
      {items.map(item => (
        <InboxCard key={item.id} item={item} projects={projects} onDone={refresh} />
      ))}
    </div>
  );
}

function InboxCard({
  item,
  projects,
  onDone,
}: {
  item: RecallItem;
  projects: RecallProject[];
  onDone: () => void;
}) {
  const meta = typeMeta(item.type);
  const Icon = meta.icon;
  const triage = trpc.recall.triage.useMutation();
  const assign = trpc.recall.items.assign.useMutation();
  const createProject = trpc.recall.projects.create.useMutation();
  const createTask = trpc.recall.tasks.create.useMutation();
  const createContact = trpc.recall.contacts.create.useMutation();
  const [suggestion, setSuggestion] = useState<Awaited<ReturnType<typeof triage.mutateAsync>> | null>(null);
  const [chosenProject, setChosenProject] = useState<string>("");
  const [chosenTasks, setChosenTasks] = useState<Record<number, boolean>>({});

  const runTriage = async () => {
    try {
      const res = await triage.mutateAsync({ itemId: item.id });
      setSuggestion(res);
      setChosenProject(res.projectId ? String(res.projectId) : res.newProjectName ? "__new__" : "");
      setChosenTasks(Object.fromEntries(res.tasks.map((_, i) => [i, true])));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Vorschlag fehlgeschlagen.");
    }
  };

  const confirm = async () => {
    try {
      let projectId: number | null = null;
      if (chosenProject === "__new__" && suggestion?.newProjectName) {
        const p = await createProject.mutateAsync({ name: suggestion.newProjectName });
        projectId = p.id;
      } else if (chosenProject && chosenProject !== "none") {
        projectId = Number(chosenProject);
      }

      // optional Kontakt anlegen
      if (suggestion?.contactName) {
        await createContact
          .mutateAsync({ name: suggestion.contactName, kind: "kunde" })
          .catch(() => undefined);
      }

      await assign.mutateAsync({ id: item.id, projectId, status: "filed" });

      // bestätigte Aufgaben anlegen
      if (suggestion) {
        await Promise.all(
          suggestion.tasks
            .filter((_, i) => chosenTasks[i])
            .map(title =>
              createTask.mutateAsync({ title, projectId, sourceItemId: item.id })
            )
        );
      }
      toast.success("Einsortiert.");
      onDone();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Einsortieren fehlgeschlagen.");
    }
  };

  const quickFile = async (projectId: number | null) => {
    await assign.mutateAsync({ id: item.id, projectId, status: "filed" });
    toast.success("Einsortiert.");
    onDone();
  };

  return (
    <Card>
      <CardContent className="space-y-3 p-4">
        <div className="flex items-start gap-2">
          <span className={`mt-0.5 inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-xs ${meta.badgeClass}`}>
            <Icon className="h-3 w-3" /> {meta.label}
          </span>
          <div className="min-w-0 flex-1">
            <div className="font-medium">{item.title || "Notiz"}</div>
            <p className="text-sm text-muted-foreground">{item.summary || item.content.slice(0, 200)}</p>
            {item.fileName && (
              <div className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                <FileText className="h-3.5 w-3.5" /> {item.fileName}
              </div>
            )}
          </div>
          <span className="shrink-0 text-xs text-muted-foreground">{formatRelativeDate(item.createdAt)}</span>
        </div>

        {!suggestion ? (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={runTriage} disabled={triage.isPending} className="gap-2">
              {triage.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              KI-Vorschlag
            </Button>
            <Select onValueChange={v => quickFile(v === "none" ? null : Number(v))}>
              <SelectTrigger className="h-9 w-[200px]">
                <SelectValue placeholder="Direkt einsortieren …" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Ohne Projekt ablegen</SelectItem>
                {projects.map(p => (
                  <SelectItem key={p.id} value={String(p.id)}>{p.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : (
          <div className="space-y-3 rounded-md border bg-muted/30 p-3">
            {suggestion.rationale && (
              <p className="text-sm italic text-muted-foreground">„{suggestion.rationale}"</p>
            )}

            <div className="space-y-1.5">
              <Label className="text-xs">Projekt</Label>
              <Select value={chosenProject} onValueChange={setChosenProject}>
                <SelectTrigger className="h-9">
                  <SelectValue placeholder="Projekt wählen" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Ohne Projekt</SelectItem>
                  {suggestion.newProjectName && (
                    <SelectItem value="__new__">
                      ✨ Neu: {suggestion.newProjectName}
                    </SelectItem>
                  )}
                  {projects.map(p => (
                    <SelectItem key={p.id} value={String(p.id)}>{p.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {suggestion.contactName && (
              <div className="text-sm">
                <span className="text-muted-foreground">Kontakt: </span>
                <Badge variant="outline">{suggestion.contactName}</Badge>
              </div>
            )}

            {suggestion.tasks.length > 0 && (
              <div>
                <Label className="text-xs">Aufgaben anlegen</Label>
                <div className="mt-1 space-y-1">
                  {suggestion.tasks.map((t, i) => (
                    <label key={i} className="flex cursor-pointer items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={!!chosenTasks[i]}
                        onChange={e => setChosenTasks(s => ({ ...s, [i]: e.target.checked }))}
                      />
                      {t}
                    </label>
                  ))}
                </div>
              </div>
            )}

            {suggestion.missingInfo.length > 0 && (
              <div className="rounded border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900">
                <div className="mb-1 flex items-center gap-1 font-medium">
                  <AlertTriangle className="h-3.5 w-3.5" /> Fehlt noch
                </div>
                <ul className="list-inside list-disc">
                  {suggestion.missingInfo.map((m, i) => <li key={i}>{m}</li>)}
                </ul>
              </div>
            )}

            <Button size="sm" onClick={confirm} disabled={assign.isPending} className="gap-2">
              {assign.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
              Bestätigen &amp; einsortieren
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ===========================================================================
// AUFGABEN
// ===========================================================================
export function TasksView({ projects }: { projects: RecallProject[] }) {
  const utils = trpc.useUtils();
  const [showDone, setShowDone] = useState(false);
  const tasksQuery = trpc.recall.tasks.list.useQuery(
    showDone ? undefined : { status: "offen" }
  );
  const create = trpc.recall.tasks.create.useMutation();
  const update = trpc.recall.tasks.update.useMutation();
  const del = trpc.recall.tasks.delete.useMutation();
  const [title, setTitle] = useState("");
  const [projectId, setProjectId] = useState<string>("none");

  const tasks = (tasksQuery.data ?? []) as RecallTask[];
  const refresh = () => {
    utils.recall.tasks.list.invalidate();
    utils.recall.stats.invalidate();
  };

  const projectName = (id: number | null) => projects.find(p => p.id === id)?.name ?? null;
  const today = todayStr();
  const dueToday = tasks.filter(t => t.status === "offen" && t.dueDate && t.dueDate <= today);

  const add = async () => {
    if (!title.trim()) return;
    await create.mutateAsync({
      title: title.trim(),
      projectId: projectId === "none" ? null : Number(projectId),
    });
    setTitle("");
    refresh();
  };

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <Input
          value={title}
          onChange={e => setTitle(e.target.value)}
          onKeyDown={e => e.key === "Enter" && add()}
          placeholder="Neue Aufgabe … z. B. Kunden wegen Material fragen"
        />
        {projects.length > 0 && (
          <Select value={projectId} onValueChange={setProjectId}>
            <SelectTrigger className="w-[170px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Ohne Projekt</SelectItem>
              {projects.map(p => (
                <SelectItem key={p.id} value={String(p.id)}>{p.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        <Button onClick={add} disabled={create.isPending || !title.trim()} className="gap-2">
          <Plus className="h-4 w-4" /> Anlegen
        </Button>
      </div>

      {dueToday.length > 0 && (
        <div className="rounded-lg border border-[var(--fabrica-red)]/30 bg-[var(--fabrica-red)]/5 p-3">
          <div className="mb-2 flex items-center gap-2 text-sm font-semibold">
            <CalendarClock className="h-4 w-4 text-[var(--fabrica-red)]" /> Heute wichtig
          </div>
          <div className="space-y-1.5">
            {dueToday.map(t => (
              <TaskRow key={t.id} task={t} projectName={projectName(t.projectId)} onUpdate={update} onDelete={del} onChanged={refresh} />
            ))}
          </div>
        </div>
      )}

      <div className="flex items-center justify-between">
        <span className="text-sm text-muted-foreground">
          {tasks.filter(t => t.status === "offen").length} offen
        </span>
        <label className="flex cursor-pointer items-center gap-2 text-sm text-muted-foreground">
          <input type="checkbox" checked={showDone} onChange={e => setShowDone(e.target.checked)} />
          Erledigte zeigen
        </label>
      </div>

      <div className="space-y-1.5">
        {tasks.length === 0 && (
          <p className="py-8 text-center text-sm text-muted-foreground">Keine Aufgaben – alles erledigt.</p>
        )}
        {tasks.map(t => (
          <TaskRow key={t.id} task={t} projectName={projectName(t.projectId)} onUpdate={update} onDelete={del} onChanged={refresh} />
        ))}
      </div>
    </div>
  );
}

function TaskRow({
  task,
  projectName,
  onUpdate,
  onDelete,
  onChanged,
}: {
  task: RecallTask;
  projectName: string | null;
  onUpdate: ReturnType<typeof trpc.recall.tasks.update.useMutation>;
  onDelete: ReturnType<typeof trpc.recall.tasks.delete.useMutation>;
  onChanged: () => void;
}) {
  const done = task.status === "erledigt";
  return (
    <div className="flex items-center gap-2 rounded-md border bg-background p-2">
      <button
        onClick={() =>
          onUpdate.mutate(
            { id: task.id, status: done ? "offen" : "erledigt" },
            { onSuccess: onChanged }
          )
        }
        className="text-muted-foreground hover:text-foreground"
      >
        {done ? (
          <CheckCircle2 className="h-5 w-5 text-emerald-500" />
        ) : (
          <Circle className="h-5 w-5" />
        )}
      </button>
      <span className={`flex-1 text-sm ${done ? "text-muted-foreground line-through" : ""}`}>
        {task.title}
      </span>
      {projectName && <Badge variant="outline" className="font-normal">{projectName}</Badge>}
      {task.dueDate && (
        <span className="text-xs text-muted-foreground">{task.dueDate}</span>
      )}
      <button
        onClick={() => onDelete.mutate({ id: task.id }, { onSuccess: onChanged })}
        className="rounded p-1 text-destructive hover:bg-destructive/10"
      >
        <Trash2 className="h-4 w-4" />
      </button>
    </div>
  );
}

// ===========================================================================
// KONTAKTE
// ===========================================================================
export function ContactsView() {
  const utils = trpc.useUtils();
  const contactsQuery = trpc.recall.contacts.list.useQuery();
  const create = trpc.recall.contacts.create.useMutation();
  const del = trpc.recall.contacts.delete.useMutation();
  const contacts = (contactsQuery.data ?? []) as RecallContact[];

  const [name, setName] = useState("");
  const [kind, setKind] = useState<ContactKind>("kunde");
  const [company, setCompany] = useState("");

  const refresh = () => utils.recall.contacts.list.invalidate();

  const add = async () => {
    if (!name.trim()) return;
    await create.mutateAsync({ name: name.trim(), kind, company: company.trim() || undefined });
    setName("");
    setCompany("");
    refresh();
  };

  const kindIcon = (k: ContactKind) =>
    k === "lieferant" ? Truck : k === "kontakt" ? User : Building2;

  return (
    <div className="space-y-4">
      <div className="grid gap-2 sm:grid-cols-[1fr_auto_1fr_auto]">
        <Input value={name} onChange={e => setName(e.target.value)} placeholder="Name" />
        <Select value={kind} onValueChange={v => setKind(v as ContactKind)}>
          <SelectTrigger className="w-[130px]"><SelectValue /></SelectTrigger>
          <SelectContent>
            {(["kunde", "lieferant", "kontakt"] as ContactKind[]).map(k => (
              <SelectItem key={k} value={k}>{CONTACT_KIND_LABEL[k]}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Input value={company} onChange={e => setCompany(e.target.value)} placeholder="Firma (optional)" />
        <Button onClick={add} disabled={create.isPending || !name.trim()} className="gap-2">
          <Plus className="h-4 w-4" /> Anlegen
        </Button>
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        {contacts.length === 0 && (
          <p className="py-8 text-center text-sm text-muted-foreground sm:col-span-2">
            Noch keine Kontakte.
          </p>
        )}
        {contacts.map(c => {
          const KindIcon = kindIcon(c.kind);
          return (
            <div key={c.id} className="flex items-start gap-3 rounded-md border bg-background p-3">
              <KindIcon className="mt-0.5 h-5 w-5 text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <div className="font-medium">{c.name}</div>
                <div className="text-xs text-muted-foreground">
                  {CONTACT_KIND_LABEL[c.kind]}
                  {c.company ? ` · ${c.company}` : ""}
                  {c.email ? ` · ${c.email}` : ""}
                  {c.phone ? ` · ${c.phone}` : ""}
                </div>
              </div>
              <button
                onClick={() => del.mutate({ id: c.id }, { onSuccess: refresh })}
                className="rounded p-1 text-destructive hover:bg-destructive/10"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ===========================================================================
// PROJEKTE + DETAIL
// ===========================================================================
export function ProjectsView({ projects }: { projects: RecallProject[] }) {
  const [openId, setOpenId] = useState<number | null>(null);

  if (openId != null) {
    return <ProjectDetail projectId={openId} onBack={() => setOpenId(null)} />;
  }

  if (projects.length === 0) {
    return (
      <div className="rounded-lg border border-dashed py-16 text-center">
        <FolderKanban className="mx-auto mb-3 h-10 w-10 text-muted-foreground/50" />
        <p className="text-sm text-muted-foreground">
          Noch keine Projekte. Sie entstehen automatisch beim Einsortieren in der Inbox – oder leg oben über „Projekte" eins an.
        </p>
      </div>
    );
  }

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {projects.map(p => (
        <button
          key={p.id}
          onClick={() => setOpenId(p.id)}
          className="rounded-lg border bg-background p-4 text-left transition hover:border-[var(--fabrica-red)]/40 hover:shadow-sm"
        >
          <div className="flex items-center justify-between">
            <span className="font-semibold">{p.name}</span>
            <Badge variant="outline" className="font-normal">
              {PROJECT_STATUS_LABEL[p.status ?? "aktiv"]}
            </Badge>
          </div>
          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
            {p.material && <span>Material: {p.material}</span>}
            {p.process && <span>Verfahren: {p.process}</span>}
            {p.dueDate && <span>Termin: {p.dueDate}</span>}
          </div>
          <div className="mt-2 flex items-center gap-1 text-xs text-[var(--fabrica-red)]">
            Öffnen <ArrowRight className="h-3.5 w-3.5" />
          </div>
        </button>
      ))}
    </div>
  );
}

function ProjectDetail({ projectId, onBack }: { projectId: number; onBack: () => void }) {
  const utils = trpc.useUtils();
  const project = trpc.recall.projects.get.useQuery({ id: projectId }).data as RecallProject | undefined;
  const itemsQuery = trpc.recall.items.list.useQuery({ projectId });
  const tasksQuery = trpc.recall.tasks.list.useQuery({ projectId });
  const summarize = trpc.recall.projects.summarize.useMutation();
  const updateProject = trpc.recall.projects.update.useMutation();
  const [summary, setSummary] = useState<Record<string, any> | null>(null);

  const items = (itemsQuery.data ?? []) as RecallItem[];
  const tasks = (tasksQuery.data ?? []) as RecallTask[];

  const loadSummary = async (refresh = false) => {
    try {
      const res = await summarize.mutateAsync({ id: projectId, refresh });
      setSummary(res.summary as Record<string, any>);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Zusammenfassung fehlgeschlagen.");
    }
  };

  return (
    <div className="space-y-4">
      <button onClick={onBack} className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ChevronLeft className="h-4 w-4" /> Zurück zu Projekten
      </button>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">{project?.name ?? "…"}</h2>
          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
            {project?.material && <span>Material: {project.material}</span>}
            {project?.process && <span>Verfahren: {project.process}</span>}
            {project?.dueDate && <span>Termin: {project.dueDate}</span>}
          </div>
        </div>
        {project && (
          <Select
            value={project.status ?? "aktiv"}
            onValueChange={v => updateProject.mutate({ id: projectId, status: v as any }, { onSuccess: () => utils.recall.projects.get.invalidate() })}
          >
            <SelectTrigger className="w-[160px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              {PROJECT_STATUS_ORDER.map(s => (
                <SelectItem key={s} value={s}>{PROJECT_STATUS_LABEL[s]}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>

      {/* KI-Zusammenfassung */}
      <Card>
        <CardContent className="space-y-3 p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-semibold">
              <Sparkles className="h-4 w-4 text-[var(--fabrica-red)]" /> KI-Zusammenfassung
            </div>
            <Button size="sm" variant="outline" onClick={() => loadSummary(true)} disabled={summarize.isPending} className="gap-2">
              {summarize.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              {summary ? "Aktualisieren" : "Erstellen"}
            </Button>
          </div>
          {!summary ? (
            <p className="text-sm text-muted-foreground">
              Noch keine Zusammenfassung. Klick auf „Erstellen", um Stand, offene Fragen, nächste Schritte und Risiken zu bündeln.
            </p>
          ) : (
            <div className="space-y-3 text-sm">
              {summary.aktuellerStand && (
                <SummaryBlock title="Aktueller Stand" text={summary.aktuellerStand} />
              )}
              {summary.letzteEntscheidung && (
                <SummaryBlock title="Letzte Entscheidung" text={summary.letzteEntscheidung} />
              )}
              <SummaryList icon={<HelpCircle className="h-3.5 w-3.5" />} title="Offene Fragen" items={summary.offeneFragen} />
              <SummaryList icon={<ArrowRight className="h-3.5 w-3.5" />} title="Nächste Schritte" items={summary.naechsteSchritte} />
              <SummaryList icon={<AlertTriangle className="h-3.5 w-3.5" />} title="Risiken" items={summary.risiken} />
              <SummaryList icon={<AlertTriangle className="h-3.5 w-3.5" />} title="Fehlt noch" items={summary.fehlendeInfos} amber />
            </div>
          )}
        </CardContent>
      </Card>

      {/* Projekt-Chat */}
      <ProjectChat projectId={projectId} />

      {/* Aufgaben */}
      {tasks.length > 0 && (
        <div>
          <div className="mb-2 text-sm font-semibold">Aufgaben ({tasks.filter(t => t.status === "offen").length} offen)</div>
          <div className="space-y-1.5">
            {tasks.map(t => (
              <div key={t.id} className="flex items-center gap-2 rounded-md border bg-background p-2 text-sm">
                {t.status === "erledigt" ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                ) : (
                  <Circle className="h-4 w-4 text-muted-foreground" />
                )}
                <span className={t.status === "erledigt" ? "text-muted-foreground line-through" : ""}>{t.title}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Einsortierte Inhalte */}
      <div>
        <div className="mb-2 text-sm font-semibold">Einsortierte Inhalte ({items.length})</div>
        <div className="space-y-2">
          {items.length === 0 && (
            <p className="text-sm text-muted-foreground">Noch nichts diesem Projekt zugeordnet.</p>
          )}
          {items.map(item => {
            const meta = typeMeta(item.type);
            const Icon = meta.icon;
            return (
              <div key={item.id} className="flex items-start gap-2 rounded-md border bg-background p-3 text-sm">
                <Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0">
                  <div className="font-medium">{item.title || "Notiz"}</div>
                  <div className="text-xs text-muted-foreground">{item.summary || item.content.slice(0, 160)}</div>
                  {item.fileName && (
                    <a href={item.fileUrl ?? "#"} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs text-[var(--fabrica-red)]">
                      <FileText className="h-3.5 w-3.5" /> {item.fileName}
                    </a>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function SummaryBlock({ title, text }: { title: string; text: string }) {
  return (
    <div>
      <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</div>
      <p className="whitespace-pre-wrap">{text}</p>
    </div>
  );
}

function SummaryList({
  title,
  items,
  icon,
  amber,
}: {
  title: string;
  items?: string[];
  icon: React.ReactNode;
  amber?: boolean;
}) {
  if (!items || items.length === 0) return null;
  return (
    <div className={amber ? "rounded border border-amber-200 bg-amber-50 p-2 text-amber-900" : ""}>
      <div className="mb-1 flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {icon} {title}
      </div>
      <ul className="list-inside list-disc space-y-0.5">
        {items.map((it, i) => <li key={i}>{it}</li>)}
      </ul>
    </div>
  );
}

function ProjectChat({ projectId }: { projectId: number }) {
  const chat = trpc.recall.projects.chat.useMutation();
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<string | null>(null);

  const run = async () => {
    if (!question.trim()) return;
    setAnswer(null);
    try {
      const res = await chat.mutateAsync({ id: projectId, question: question.trim() });
      setAnswer(res.answer);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Anfrage fehlgeschlagen.");
    }
  };

  return (
    <Card>
      <CardContent className="space-y-2 p-4">
        <div className="flex items-center gap-2 font-semibold">
          <MessageCircle className="h-4 w-4 text-[var(--fabrica-red)]" /> Mit dem Projektwissen chatten
        </div>
        <div className="flex gap-2">
          <Input
            value={question}
            onChange={e => setQuestion(e.target.value)}
            onKeyDown={e => e.key === "Enter" && run()}
            placeholder="z. B. Was ist der aktuelle Stand? Welche Materialentscheidung wurde getroffen?"
          />
          <Button onClick={run} disabled={chat.isPending} className="gap-2">
            {chat.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            Fragen
          </Button>
        </div>
        {answer && (
          <div className="rounded-md border bg-muted/40 p-3 text-sm leading-relaxed whitespace-pre-wrap">
            {answer}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ===========================================================================
function Centered({ children }: { children: React.ReactNode }) {
  return <div className="flex justify-center py-12">{children}</div>;
}
