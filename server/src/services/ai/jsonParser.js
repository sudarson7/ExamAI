/**
 * Extract and parse a JSON object from an LLM response, stripping markdown code fences if present.
 */
export function parseJsonResponse(rawText, fallbackError = 'AI returned an invalid JSON format.') {
  let cleaned = (rawText || '').trim();
  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch) cleaned = fenceMatch[1].trim();

  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
    cleaned = cleaned.slice(firstBrace, lastBrace + 1);
  }

  try {
    return JSON.parse(cleaned);
  } catch {
    throw new Error(fallbackError);
  }
}
