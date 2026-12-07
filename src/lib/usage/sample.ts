/**
 * A SYNTHETIC usage export for "Try a sample file": 30 days, five models, made-up amounts.
 * It lets visitors see the analysis without uploading anything, and backs the E2E test.
 */
const MODELS: [id: string, promptPerM: number, completionPerM: number, dailyM: number][] = [
  ["anthropic/claude-sonnet-5.5", 3, 15, 9],
  ["x-ai/grok-4.5", 1, 5, 4],
  ["openai/gpt-oss-120b", 0.05, 0.2, 12],
  ["deepseek/deepseek-v4-flash", 0.2, 0.8, 6],
  ["acme/custom-finetune", 0.5, 1.5, 1],
];

export function sampleUsageCsv(end = "2026-12-06", days = 30): string {
  const lines = ["Date,Model,Prompt Tokens,Completion Tokens,Requests,Spend (USD)"];
  const endMs = Date.parse(`${end}T00:00:00Z`);
  for (let d = days - 1; d >= 0; d--) {
    const date = new Date(endMs - d * 86_400_000).toISOString().slice(0, 10);
    MODELS.forEach(([id, pIn, pOut, dailyM], i) => {
      // Smooth, deterministic variation: weekdays busier, a slow upward drift.
      const weekday = new Date(endMs - d * 86_400_000).getUTCDay();
      const factor =
        (weekday === 0 || weekday === 6 ? 0.6 : 1.1) *
        (1 + (days - d) / 120) *
        (1 + ((i * 7 + d) % 5) / 20);
      const total = dailyM * 1e6 * factor;
      const prompt = Math.round(total * 0.82);
      const completion = Math.round(total * 0.18);
      const spend = (prompt * pIn + completion * pOut) / 1e6;
      const requests = Math.round(total / 6000);
      lines.push(`${date},${id},${prompt},${completion},${requests},${spend.toFixed(4)}`);
    });
  }
  return `${lines.join("\n")}\n`;
}
