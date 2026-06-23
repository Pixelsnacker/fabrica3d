import { z } from "zod";
import { protectedProcedure, router } from "../_core/trpc";
import { embedText, hybridScore } from "../_core/embeddings";
import { answerFromContext, enrichItem, RECALL_TYPES } from "../recall.ai";
import type { RecallItem } from "../../drizzle/schema";
import * as recallDb from "../recall.db";

const typeEnum = z.enum(["note", "lesson", "material", "supplier", "printjob"]);

/** Baut den Text, aus dem das Embedding berechnet wird (Titel + Inhalt + Tags + Meta). */
function buildEmbedText(parts: {
  title?: string | null;
  content: string;
  tags?: string[] | null;
  meta?: Record<string, unknown> | null;
}): string {
  const metaText = parts.meta
    ? Object.entries(parts.meta)
        .map(([k, v]) => `${k}: ${String(v)}`)
        .join("\n")
    : "";
  return [parts.title ?? "", parts.content, (parts.tags ?? []).join(" "), metaText]
    .filter(Boolean)
    .join("\n");
}

/** Reduziert einen Treffer auf das, was die Suche braucht (ohne großen Embedding-Vektor). */
function searchableText(item: RecallItem): string {
  return buildEmbedText({
    title: item.title,
    content: item.content,
    tags: item.tags,
    meta: item.meta,
  });
}

export const recallRouter = router({
  // -------------------------------------------------------------------------
  // Projekte
  // -------------------------------------------------------------------------
  projects: router({
    list: protectedProcedure.query(({ ctx }) =>
      recallDb.listProjects(ctx.user.openId)
    ),
    create: protectedProcedure
      .input(
        z.object({
          name: z.string().min(1).max(200),
          description: z.string().max(2000).optional(),
          color: z.string().max(20).optional(),
        })
      )
      .mutation(({ ctx, input }) =>
        recallDb.createProject(ctx.user.openId, input)
      ),
    update: protectedProcedure
      .input(
        z.object({
          id: z.number().int(),
          name: z.string().min(1).max(200).optional(),
          description: z.string().max(2000).nullable().optional(),
          color: z.string().max(20).nullable().optional(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const { id, ...patch } = input;
        await recallDb.updateProject(ctx.user.openId, id, patch);
        return { success: true } as const;
      }),
    delete: protectedProcedure
      .input(z.object({ id: z.number().int() }))
      .mutation(async ({ ctx, input }) => {
        await recallDb.deleteProject(ctx.user.openId, input.id);
        return { success: true } as const;
      }),
  }),

  // -------------------------------------------------------------------------
  // Erinnerungen
  // -------------------------------------------------------------------------
  items: router({
    list: protectedProcedure
      .input(
        z
          .object({
            projectId: z.number().int().nullable().optional(),
            type: typeEnum.optional(),
            includeArchived: z.boolean().optional(),
          })
          .optional()
      )
      .query(({ ctx, input }) =>
        recallDb.listItems(ctx.user.openId, input ?? {})
      ),

    get: protectedProcedure
      .input(z.object({ id: z.number().int() }))
      .query(({ ctx, input }) => recallDb.getItem(ctx.user.openId, input.id)),

    create: protectedProcedure
      .input(
        z.object({
          content: z.string().min(1).max(20000),
          typeHint: typeEnum.optional(),
          projectId: z.number().int().nullable().optional(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const enriched = await enrichItem(input.content, input.typeHint);
        const embedInput = buildEmbedText({
          title: enriched.title,
          content: input.content,
          tags: enriched.tags,
          meta: enriched.meta,
        });
        const { vector, model } = await embedText(embedInput);

        return recallDb.insertItem({
          openId: ctx.user.openId,
          projectId: input.projectId ?? null,
          type: enriched.type,
          title: enriched.title,
          content: input.content,
          summary: enriched.summary,
          tags: enriched.tags,
          meta: enriched.meta,
          embedding: vector,
          embeddingModel: model,
        });
      }),

    update: protectedProcedure
      .input(
        z.object({
          id: z.number().int(),
          title: z.string().max(300).optional(),
          content: z.string().min(1).max(20000).optional(),
          summary: z.string().max(2000).nullable().optional(),
          type: typeEnum.optional(),
          projectId: z.number().int().nullable().optional(),
          tags: z.array(z.string()).optional(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const existing = await recallDb.getItem(ctx.user.openId, input.id);
        if (!existing) throw new Error("Eintrag nicht gefunden.");

        const patch: Record<string, unknown> = {};
        if (input.title !== undefined) patch.title = input.title;
        if (input.content !== undefined) patch.content = input.content;
        if (input.summary !== undefined) patch.summary = input.summary;
        if (input.type !== undefined) patch.type = input.type;
        if (input.projectId !== undefined) patch.projectId = input.projectId;
        if (input.tags !== undefined) patch.tags = input.tags;

        // Inhaltsrelevante Änderungen → Embedding neu berechnen.
        if (
          input.content !== undefined ||
          input.title !== undefined ||
          input.tags !== undefined
        ) {
          const embedInput = buildEmbedText({
            title: input.title ?? existing.title,
            content: input.content ?? existing.content,
            tags: input.tags ?? existing.tags,
            meta: existing.meta,
          });
          const { vector, model } = await embedText(embedInput);
          patch.embedding = vector;
          patch.embeddingModel = model;
        }

        await recallDb.updateItem(ctx.user.openId, input.id, patch);
        return recallDb.getItem(ctx.user.openId, input.id);
      }),

    setPinned: protectedProcedure
      .input(z.object({ id: z.number().int(), pinned: z.boolean() }))
      .mutation(async ({ ctx, input }) => {
        await recallDb.updateItem(ctx.user.openId, input.id, {
          pinned: input.pinned,
        });
        return { success: true } as const;
      }),

    setArchived: protectedProcedure
      .input(z.object({ id: z.number().int(), archived: z.boolean() }))
      .mutation(async ({ ctx, input }) => {
        await recallDb.updateItem(ctx.user.openId, input.id, {
          archivedAt: input.archived ? new Date() : null,
        });
        return { success: true } as const;
      }),

    delete: protectedProcedure
      .input(z.object({ id: z.number().int() }))
      .mutation(async ({ ctx, input }) => {
        await recallDb.deleteItem(ctx.user.openId, input.id);
        return { success: true } as const;
      }),
  }),

  // -------------------------------------------------------------------------
  // Semantische Suche
  // -------------------------------------------------------------------------
  search: protectedProcedure
    .input(
      z.object({
        query: z.string().min(1).max(1000),
        type: typeEnum.optional(),
        projectId: z.number().int().nullable().optional(),
        limit: z.number().int().min(1).max(50).default(15),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const { vector } = await embedText(input.query);
      let items = await recallDb.allActiveItems(ctx.user.openId);
      if (input.type) items = items.filter(i => i.type === input.type);
      if (input.projectId != null)
        items = items.filter(i => i.projectId === input.projectId);

      const scored = items
        .map(item => ({
          item,
          score: hybridScore({
            queryVector: vector,
            itemVector: item.embedding,
            queryText: input.query,
            itemText: searchableText(item),
          }),
        }))
        .filter(s => s.score > 0.02)
        .sort((a, b) => b.score - a.score)
        .slice(0, input.limit);

      await recallDb.touchSurfaced(
        ctx.user.openId,
        scored.map(s => s.item.id)
      );

      return scored.map(s => ({ ...s.item, score: Number(s.score.toFixed(4)) }));
    }),

  // -------------------------------------------------------------------------
  // Fragen (RAG) – Antwort + Quellen
  // -------------------------------------------------------------------------
  ask: protectedProcedure
    .input(z.object({ question: z.string().min(1).max(1000) }))
    .mutation(async ({ ctx, input }) => {
      const { vector } = await embedText(input.question);
      const items = await recallDb.allActiveItems(ctx.user.openId);
      const top = items
        .map(item => ({
          item,
          score: hybridScore({
            queryVector: vector,
            itemVector: item.embedding,
            queryText: input.question,
            itemText: searchableText(item),
          }),
        }))
        .sort((a, b) => b.score - a.score)
        .slice(0, 6)
        .filter(s => s.score > 0.02);

      const answer = await answerFromContext(
        input.question,
        top.map(s => ({
          id: s.item.id,
          title: s.item.title ?? "",
          content: s.item.content,
          type: s.item.type,
        }))
      );

      await recallDb.touchSurfaced(
        ctx.user.openId,
        top.map(s => s.item.id)
      );

      return {
        answer,
        sources: top.map(s => ({ ...s.item, score: Number(s.score.toFixed(4)) })),
      };
    }),

  // -------------------------------------------------------------------------
  // Wieder-Auftauchen (Spaced-Recall) – ADS-Kern: nichts geht verloren
  // -------------------------------------------------------------------------
  resurface: protectedProcedure
    .input(z.object({ count: z.number().int().min(1).max(10).default(3) }).optional())
    .query(async ({ ctx, input }) => {
      const count = input?.count ?? 3;
      const items = await recallDb.allActiveItems(ctx.user.openId);
      if (items.length === 0) return [];

      const now = Date.now();
      // Score: lange nicht gesehen + angeheftet bevorzugt + etwas Zufall.
      const scored = items
        .map(item => {
          const lastSeen = item.lastSurfacedAt
            ? new Date(item.lastSurfacedAt).getTime()
            : new Date(item.createdAt).getTime();
          const ageDays = (now - lastSeen) / (1000 * 60 * 60 * 24);
          const pinBoost = item.pinned ? 5 : 0;
          return { item, score: ageDays + pinBoost + Math.random() * 2 };
        })
        .sort((a, b) => b.score - a.score)
        .slice(0, count);

      await recallDb.touchSurfaced(
        ctx.user.openId,
        scored.map(s => s.item.id)
      );
      return scored.map(s => s.item);
    }),

  // -------------------------------------------------------------------------
  // Statistik fürs Dashboard
  // -------------------------------------------------------------------------
  stats: protectedProcedure.query(async ({ ctx }) => {
    const items = await recallDb.allActiveItems(ctx.user.openId);
    const byType: Record<string, number> = {};
    for (const t of RECALL_TYPES) byType[t] = 0;
    for (const i of items) byType[i.type] = (byType[i.type] ?? 0) + 1;
    const projects = await recallDb.listProjects(ctx.user.openId);
    return { total: items.length, byType, projects: projects.length };
  }),

  // -------------------------------------------------------------------------
  // Backup (Basis für Google-Drive-Sync)
  // -------------------------------------------------------------------------
  backup: router({
    export: protectedProcedure.query(({ ctx }) =>
      recallDb.exportAll(ctx.user.openId)
    ),
    import: protectedProcedure
      .input(
        z.object({
          version: z.literal(1),
          exportedAt: z.string(),
          projects: z.array(z.any()),
          items: z.array(z.any()),
        })
      )
      .mutation(({ ctx, input }) =>
        recallDb.importAll(ctx.user.openId, input as recallDb.RecallExport)
      ),
  }),
});
