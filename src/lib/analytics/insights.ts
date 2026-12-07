import { OTHER_COMPANY, type Dataset, type ModelInfo } from "@/lib/data/normalize";

import { estimatedSpend } from "./cost";
import { compact, longDate, pct, signedPct, signedPoints } from "./format";
import { newEntrants } from "./lifecycle";
import { groupSeries, rankGroups, sliceValues, type DayWindow } from "./series";
import { hhi, pctChange, periodChange, sum } from "./stats";

export interface Kpis {
  windowTokens: number;
  windowDays: number;
  latestDate: string | null;
  latestTokens: number;
  dayOverDay: number | null;
  weekOverWeek: number | null;
  monthOverMonth: number | null;
  /** HHI across companies over the window (the `other` bucket excluded: it is many models). */
  hhi: number;
  topModel: { model: ModelInfo; share: number } | null;
  topCompany: { label: string; share: number } | null;
  estSpend: number;
  /** Share of window tokens that had a list price (the rest is excluded from spend). */
  pricedShare: number;
}

export function computeKpis(ds: Dataset, w: DayWindow, promptShare: number): Kpis {
  const totals = ds.totals;
  const windowTotals = sliceValues(totals, w);
  const windowTokens = sum(windowTotals);
  const latestTokens = totals[w.end] ?? 0;
  const prevDay = w.end > 0 ? (totals[w.end - 1] ?? 0) : 0;

  const models = rankGroups(groupSeries(ds, "model"), w).filter((g) => !g.members[0]?.isOther);
  const top = models[0];
  const companies = rankGroups(groupSeries(ds, "company"), w).filter(
    (g) => g.key !== OTHER_COMPANY,
  );

  let estSpend = 0;
  let priced = 0;
  ds.models.forEach((model, i) => {
    if (model.isOther) return;
    const t = sum(sliceValues(ds.series[i] ?? [], w));
    const spend = estimatedSpend(model, t, promptShare);
    if (spend != null) {
      estSpend += spend;
      priced += t;
    }
  });

  return {
    windowTokens,
    windowDays: windowTotals.length,
    latestDate: ds.dates[w.end] ?? null,
    latestTokens,
    dayOverDay: pctChange(prevDay, latestTokens),
    weekOverWeek: periodChange(totals, 7, w.end),
    monthOverMonth: periodChange(totals, 30, w.end),
    hhi: hhi(companies.map((c) => c.total)),
    topModel:
      top && top.members[0]
        ? { model: top.members[0], share: top.total / (windowTokens || 1) }
        : null,
    topCompany: companies[0]
      ? { label: companies[0].label, share: companies[0].total / (windowTokens || 1) }
      : null,
    estSpend,
    pricedShare: windowTokens > 0 ? priced / windowTokens : 0,
  };
}

export type InsightKind = "mover-up" | "mover-down" | "entrant" | "leader" | "company";

export interface Insight {
  id: string;
  kind: InsightKind;
  title: string;
  detail: string;
  modelKey?: string;
}

interface WeekShares {
  key: string;
  label: string;
  member: ModelInfo | undefined;
  now: number;
  before: number;
}

function weekShares(ds: Dataset, grouping: "model" | "company"): WeekShares[] {
  const n = ds.dates.length;
  if (n < 14) return [];
  const thisWeek: DayWindow = { start: n - 7, end: n - 1 };
  const lastWeek: DayWindow = { start: n - 14, end: n - 8 };
  const totalNow = sum(sliceValues(ds.totals, thisWeek)) || 1;
  const totalBefore = sum(sliceValues(ds.totals, lastWeek)) || 1;
  return groupSeries(ds, grouping)
    .filter((g) => (grouping === "model" ? !g.members[0]?.isOther : g.key !== OTHER_COMPANY))
    .map((g) => ({
      key: g.key,
      label: g.label,
      member: g.members[0],
      now: sum(sliceValues(g.values, thisWeek)) / totalNow,
      before: sum(sliceValues(g.values, lastWeek)) / totalBefore,
    }));
}

/**
 * "What changed" in the last 7 days vs the 7 before, written from code so the wording is
 * reproducible. Order: leader changes, biggest gainers, biggest losers, new entrants.
 */
export function insights(ds: Dataset, limit = 8): Insight[] {
  const out: Insight[] = [];
  const models = weekShares(ds, "model");
  const companies = weekShares(ds, "company");
  if (models.length === 0) return out;

  const leaderNow = [...models].sort((a, b) => b.now - a.now)[0];
  const leaderBefore = [...models].sort((a, b) => b.before - a.before)[0];
  if (leaderNow && leaderBefore) {
    out.push(
      leaderNow.key !== leaderBefore.key
        ? {
            id: "leader-model",
            kind: "leader",
            title: `New #1 model: ${leaderNow.label}`,
            detail: `${pct(leaderNow.now)} of tokens this week, overtaking ${leaderBefore.label} (${pct(leaderBefore.now)}).`,
            modelKey: leaderNow.key,
          }
        : {
            id: "leader-model",
            kind: "leader",
            title: `${leaderNow.label} holds #1`,
            detail: `${pct(leaderNow.now)} of tokens this week (${signedPoints(leaderNow.now - leaderNow.before)} vs last week).`,
            modelKey: leaderNow.key,
          },
    );
  }
  const companyNow = [...companies].sort((a, b) => b.now - a.now)[0];
  const companyBefore = [...companies].sort((a, b) => b.before - a.before)[0];
  if (companyNow && companyBefore && companyNow.key !== companyBefore.key) {
    out.push({
      id: "leader-company",
      kind: "company",
      title: `${companyNow.label} is now the top company`,
      detail: `${pct(companyNow.now)} of tokens this week, ahead of ${companyBefore.label}.`,
    });
  }

  const movers = models.filter((m) => Math.max(m.now, m.before) >= 0.005 && m.before > 0);
  const byDelta = [...movers].sort((a, b) => b.now - b.before - (a.now - a.before));
  for (const m of byDelta.slice(0, 3)) {
    if (m.now - m.before <= 0.001) break;
    out.push({
      id: `up-${m.key}`,
      kind: "mover-up",
      title: `${m.label} gained ${signedPoints(m.now - m.before)}`,
      detail: `Share ${pct(m.before)} to ${pct(m.now)} week over week (${signedPct(pctChange(m.before, m.now))} relative).`,
      modelKey: m.key,
    });
  }
  for (const m of byDelta.slice(-3).reverse()) {
    if (m.now - m.before >= -0.001) break;
    out.push({
      id: `down-${m.key}`,
      kind: "mover-down",
      title: `${m.label} lost ${signedPoints(m.now - m.before).replace("−", "")}`,
      detail: `Share ${pct(m.before)} to ${pct(m.now)} week over week.`,
      modelKey: m.key,
    });
  }
  for (const entrant of newEntrants(ds, 14).slice(0, 3)) {
    const t = sum((ds.series[entrant.index] ?? []).slice(-7));
    out.push({
      id: `new-${entrant.model.key}`,
      kind: "entrant",
      title:
        entrant.basis === "created"
          ? `New model: ${entrant.model.name}`
          : `Entered the top 50: ${entrant.model.name}`,
      detail:
        t > 0
          ? `First in the daily top 50 on ${longDate(entrant.firstSeen)}; ${compact(t)} tokens in the last 7 days.`
          : `First in the daily top 50 on ${longDate(entrant.firstSeen)}, then dropped out of it again.`,
      modelKey: entrant.model.key,
    });
  }
  return out.slice(0, limit);
}
