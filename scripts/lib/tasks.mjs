// Pure helpers for the task-classification snapshot (public/data/tasks.json); unit-tested.
// Source: OpenRouter Data API, GET /api/v1/classifications/task?window=7d (CC BY 4.0).
// The endpoint returns SHARES of OpenRouter's sampled, classified traffic, never volumes or spend.
import { z } from "zod";

import { OPENROUTER_API } from "./refresh.mjs";

export const TASKS_URL = `${OPENROUTER_API}/classifications/task?window=7d`;

const Share = z.number().finite().min(0).max(1.0001);

export const TasksResponse = z.object({
  data: z.object({
    window_days: z.number().int().positive(),
    as_of: z.string().min(1),
    classifications: z
      .array(
        z
          .object({
            tag: z.string().min(1),
            display_name: z.string().min(1),
            macro_category: z.string().min(1),
            usage_share: Share,
            token_share: Share,
            category_usage_share: Share.optional(),
            category_token_share: Share.optional(),
            models: z
              .array(
                z
                  .object({ id: z.string().min(1), tag_usage_share: Share, tag_token_share: Share })
                  .loose(),
              )
              .default([]),
          })
          .loose(),
      )
      .min(1),
    macro_categories: z
      .array(
        z
          .object({
            key: z.string().min(1),
            label: z.string().min(1),
            usage_share: Share,
            token_share: Share,
          })
          .loose(),
      )
      .default([]),
  }),
});

const round = (x) => Math.round(x * 1e6) / 1e6;

/**
 * Normalises a response into the committed snapshot shape. Keeps only the documented fields,
 * sorts for stable diffs, and records the attribution metadata next to the data.
 */
export function parseTasks(body) {
  const { data } = TasksResponse.parse(body);
  const classifications = data.classifications
    .map((c) => ({
      tag: c.tag,
      display_name: c.display_name,
      macro_category: c.macro_category,
      usage_share: round(c.usage_share),
      token_share: round(c.token_share),
      models: c.models
        .map((m) => ({
          id: m.id,
          tag_usage_share: round(m.tag_usage_share),
          tag_token_share: round(m.tag_token_share),
        }))
        .sort((a, b) => b.tag_token_share - a.tag_token_share || a.id.localeCompare(b.id)),
    }))
    .sort((a, b) => b.token_share - a.token_share || a.tag.localeCompare(b.tag));
  const macro_categories = data.macro_categories
    .map((m) => ({
      key: m.key,
      label: m.label,
      usage_share: round(m.usage_share),
      token_share: round(m.token_share),
    }))
    .sort((a, b) => b.token_share - a.token_share);
  return {
    meta: {
      as_of: data.as_of,
      window_days: data.window_days,
      source: "openrouter-classifications",
    },
    macro_categories,
    classifications,
  };
}
