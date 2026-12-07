/**
 * A SYNTHETIC usage export for "Try a sample file": 45 days, five models, three API keys, made-up
 * amounts. It exercises every analysis (caching, providers, keys, forecast, a spike, period
 * change) so visitors can see the page without uploading anything, and backs the E2E test.
 */
type SampleModel = [
  id: string,
  provider: string,
  key: string,
  promptPerM: number,
  completionPerM: number,
  dailyM: number,
  cachedShare: number,
  tokensPerRequest: number,
];

const MODELS: SampleModel[] = [
  ["anthropic/claude-sonnet-5.5", "Anthropic", "support-bot", 3, 15, 9, 0.2, 6000],
  ["x-ai/grok-4.5", "xAI", "research-agent", 1, 5, 4, 0, 8000],
  ["openai/gpt-oss-120b", "Groq", "batch-jobs", 0.05, 0.2, 12, 0, 5000],
  ["deepseek/deepseek-v4-flash", "DeepSeek", "support-bot", 0.2, 0.8, 6, 0.5, 4000],
  ["acme/custom-finetune", "Acme", "research-agent", 0.5, 1.5, 1, 0, 3000],
];
/** Days before the end when the research agent looped (a spike for anomaly detection). */
const SPIKE_DAYS_AGO = 9;

export const SAMPLE_HEADER =
  "Date,Model,Provider,API Key,Prompt Tokens,Cached Tokens,Completion Tokens,Requests,Spend (USD)";

export function sampleUsageCsv(end = "2026-12-06", days = 45): string {
  const lines = [SAMPLE_HEADER];
  const endMs = Date.parse(`${end}T00:00:00Z`);
  for (let d = days - 1; d >= 0; d--) {
    const dayMs = endMs - d * 86_400_000;
    const date = new Date(dayMs).toISOString().slice(0, 10);
    const weekday = new Date(dayMs).getUTCDay();
    MODELS.forEach(([id, provider, key, pIn, pOut, dailyM, cachedShare, perReq], i) => {
      // Smooth, deterministic variation: weekdays busier, a slow upward drift.
      let factor =
        (weekday === 0 || weekday === 6 ? 0.6 : 1.1) *
        (1 + (days - d) / 150) *
        (1 + ((i * 7 + d) % 5) / 20);
      if (d === SPIKE_DAYS_AGO && key === "research-agent" && i === 1) factor *= 6;
      const total = dailyM * 1e6 * factor;
      const prompt = Math.round(total * 0.82);
      const cached = Math.round(prompt * cachedShare);
      const completion = Math.round(total * 0.18);
      const spend = ((prompt - cached) * pIn + cached * pIn * 0.1 + completion * pOut) / 1e6;
      const requests = Math.round(total / perReq);
      lines.push(
        `${date},${id},${provider},${key},${prompt},${cached},${completion},${requests},${spend.toFixed(4)}`,
      );
    });
  }
  return `${lines.join("\n")}\n`;
}
