// StepParser.js
// The model is instructed to reply with a single JSON object per turn.
// Sometimes it wraps it in markdown fences or trailing text. This class
// extracts the JSON safely and returns a structured error instead of
// crashing the loop, so the agent can recover by being re-prompted.

export class StepParser {
  parse(raw) {
    if (raw == null) {
      return { ok: false, error: 'Empty response from model.' };
    }
    const cleaned = stripFences(raw).trim();
    try {
      const obj = JSON.parse(cleaned);
      if (!obj.step) {
        return { ok: false, error: 'Missing "step" field in response.' };
      }
      return { ok: true, value: obj };
    } catch (e) {
      return { ok: false, error: `Invalid JSON: ${e.message}` };
    }
  }
}

function stripFences(s) {
  const fence = /^```(?:json)?\s*([\s\S]*?)\s*```$/;
  const m = s.trim().match(fence);
  return m ? m[1] : s;
}
