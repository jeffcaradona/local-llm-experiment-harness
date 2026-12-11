import { readFile } from 'node:fs/promises';

const DEFAULT_TEMPLATE = 'Write a greeting with a {target}-word count';
// Keep v2.5's spelling range and numeral fallback, including targets above 20.
const NUMBER_WORDS = [
  'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
  'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen',
  'nineteen', 'twenty',
];
const countWords = (s) => s.trim().split(/\s+/).filter(Boolean).length;

async function loadTemplates(path) {
  try {
    const raw = await readFile(path, 'utf8');
    const lines = raw
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 0 && !l.startsWith('#'));
    if (lines.length === 0) throw new Error('template file is empty after stripping comments/blank lines');
    return { templates: lines, source: path };
  } catch (err) {
    console.log(`Could not load ${path} (${err.code ?? err.message}); falling back to the single default template.`);
    return { templates: [DEFAULT_TEMPLATE], source: null };
  }
}

function promptFor(template, target) {
  const spelledNumber = NUMBER_WORDS[target] ?? String(target);
  return template.replaceAll('{target}', String(target)).replaceAll('{spelledNumber}', spelledNumber);
}

function evaluate({ text, reasoning, finishReason }, target) {
  const wordCount = countWords(text);
  return {
    // Reasoning length is a whitespace word count, never a token estimate.
    reasoningLength: reasoning ? countWords(reasoning) : null,
    wordCount,
    pass: wordCount === target,
    failureReason: wordCount === target ? null : 'word_count_mismatch',
    // Historical pass is solely word count; truncation does not veto it.
    truncated: finishReason === 'length',
  };
}

function summarize(rows, runs) {
  if (!Number.isSafeInteger(runs) || runs <= 0) {
    throw new Error('Invalid summary input: runs must be a positive safe integer');
  }
  if (!Array.isArray(rows) || rows.length !== runs) {
    throw new Error(`Invalid summary input: rows must contain exactly ${runs} attempts`);
  }
  if (rows.some((row) => typeof row.pass !== 'boolean')) {
    throw new Error('Invalid summary input: every row must have a boolean pass value');
  }
  const passCount = rows.filter((r) => r.pass).length;
  const truncatedCount = rows.filter((r) => r.truncated).length;
  const lengths = rows.map((r) => r.reasoningLength).filter((v) => typeof v === 'number');
  const avgReasoningLength = lengths.length
    ? Math.round(lengths.reduce((a, b) => a + b, 0) / lengths.length)
    : null;
  const passRate = passCount / rows.length;
  if (!Number.isFinite(passRate) || passRate < 0 || passRate > 1) {
    throw new Error('Invalid summary result: passRate must be a finite number from 0 through 1');
  }
  return { passCount, truncatedCount, avgReasoningLength, runs: rows.length, passRate };
}

function validateConfig({ targets }) {
  targets.forEach((target, index) => {
    if (!Number.isSafeInteger(target) || target < 0) {
      throw new Error(`Invalid configuration: targets[${index}] must be a non-negative safe integer`);
    }
  });
}

// One explicit workload, with no registration or module-loading framework.
export const greetingWorkload = {
  id: 'greeting',
  validateConfig,
  loadTemplates,
  promptFor,
  evaluate,
  summarize,
};
