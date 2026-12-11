import { createArtifact } from './artifact-writer.mjs';
import { callModelAttempt, getModelDigest } from './provider.mjs';

const MAX_TIMEOUT_MS = 2_147_483_647;

function requireConfig(condition, name, expectation) {
  if (!condition) throw new Error(`Invalid configuration: ${name} must be ${expectation}`);
}

function requireNonemptyArray(config, name) {
  const values = config[name];
  requireConfig(Array.isArray(values) && values.length > 0, name, 'a nonempty array');
  return values;
}

export function validateExperimentConfig(config, workload) {
  requireConfig(config !== null && typeof config === 'object' && !Array.isArray(config), 'config', 'an object');
  requireConfig(Number.isSafeInteger(config.runsPerCondition) && config.runsPerCondition > 0,
    'runsPerCondition', 'a positive safe integer');
  requireConfig(Number.isFinite(config.threshold) && config.threshold >= 0 && config.threshold <= 1,
    'threshold', 'a finite number from 0 through 1');

  requireNonemptyArray(config, 'targets');
  const temperatures = requireNonemptyArray(config, 'temperatures');
  temperatures.forEach((value, index) => {
    requireConfig(Number.isFinite(value), `temperatures[${index}]`, 'a finite number');
  });
  const maxTokensList = requireNonemptyArray(config, 'maxTokensList');
  maxTokensList.forEach((value, index) => {
    requireConfig(Number.isSafeInteger(value) && value >= 1,
      `maxTokensList[${index}]`, 'a positive safe integer');
  });

  requireConfig(Number.isSafeInteger(config.baseSeed), 'baseSeed', 'a safe integer');
  requireConfig(Number.isSafeInteger(config.baseSeed + (config.runsPerCondition - 1)),
    'baseSeed + runsPerCondition - 1', 'a safe integer');
  requireConfig(Number.isSafeInteger(config.timeoutMs) && config.timeoutMs >= 1 && config.timeoutMs <= MAX_TIMEOUT_MS,
    'timeoutMs', `an integer from 1 through ${MAX_TIMEOUT_MS}`);

  workload?.validateConfig?.(config);
}

function* experimentConditions({ targets, temperatures, maxTokensList }, templates) {
  for (const target of targets) {
    for (const temperature of temperatures) {
      for (const maxTokens of maxTokensList) {
        for (const template of templates) {
          yield { target, temperature, maxTokens, template };
        }
      }
    }
  }
}

async function executeAttempt({ baseUrl, convergenceApiKey, model, timeoutMs, condition, workload }) {
  const { target, temperature, maxTokens, prompt, seed } = condition;
  const { response, error, elapsedMs } = await callModelAttempt({
    baseUrl, convergenceApiKey, model, timeoutMs, prompt, temperature, seed, maxTokens,
  });
  if (response) {
    const evaluation = workload.evaluate(response, target);
    return { ...evaluation, ...condition, ...response, elapsedMs };
  }
  return {
    ...condition,
    error,
    pass: false,
    failureReason: 'provider_error',
    elapsedMs,
    promptTokens: null,
    completionTokens: null,
    reasoningTokens: null,
    usage: null,
    truncated: false,
  };
}

// A workload supplies template loading, rendering, evaluation, and summaries.
// Keep CLI configuration, source identity, and presentation with the caller.
export async function runExperiment({ config, workload, identity, onTemplates, onAttempt, onMatrix }) {
  validateExperimentConfig(config, workload);
  const {
    harness, baseUrl, convergenceApiKey, model, outDir, runsPerCondition, targets, temperatures,
    maxTokensList, promptTemplatesFile, baseSeed, threshold, timeoutMs,
  } = config;
  const startedAt = new Date().toISOString();
  const modelDigest = convergenceApiKey ? null : await getModelDigest({ baseUrl, model });
  const { templates, source: templatesSource } = await workload.loadTemplates(promptTemplatesFile);
  await onTemplates?.(templates);

  // State belongs to this invocation; importing or calling the runner again
  // must not carry attempts or conditions over from another experiment.
  const allResults = [];
  const matrix = [];
  const buildReport = (finished) => ({
    harness,
    ...identity,
    workload: workload.id,
    startedAt,
    finishedAt: finished ? new Date().toISOString() : null,
    complete: finished,
    environment: { nodeVersion: process.version, platform: process.platform, baseUrl, model, modelDigest },
    params: {
      runsPerCondition,
      targets,
      temperatures,
      maxTokensList,
      promptTemplatesFile: templatesSource,
      promptTemplates: templates,
      baseSeed,
      threshold,
      timeoutMs,
    },
    matrix,
    failingConditions: matrix.filter((m) => m.passRate < threshold),
    results: allResults,
  });
  const artifact = await createArtifact(outDir, startedAt, buildReport(false));

  // Preserve v2.5's dimension order and reset the seed for every condition.
  for (const dimensions of experimentConditions(config, templates)) {
    const prompt = workload.promptFor(dimensions.template, dimensions.target);
    const conditionResults = [];
    for (let runIndex = 0; runIndex < runsPerCondition; runIndex++) {
      const condition = { ...dimensions, prompt, seed: baseSeed + runIndex, run: runIndex + 1 };
      // Keep model attempts sequential to preserve experiment order and avoid concurrent provider load.
      const row = await executeAttempt({ baseUrl, convergenceApiKey, model, timeoutMs, condition, workload }); //NOSONAR: provider calls must stay sequential for reproducible sweep order.
      // Finish presentation before recording this row or starting the next attempt.
      await onAttempt?.(row); //NOSONAR: complete presentation before recording this result.
      conditionResults.push(row);
      allResults.push(row);
      // Complete the checkpoint before the next model call; write failures must stop the experiment.
      await artifact.persist(buildReport(false)); //NOSONAR: checkpoint this attempt before the next provider call.
    }
    requireConfig(conditionResults.length === runsPerCondition,
      'condition results', `exactly ${runsPerCondition} rows`);
    const summary = workload.summarize(conditionResults, runsPerCondition);
    const passCount = conditionResults.filter((row) => row.pass === true).length;
    requireConfig(summary.runs === runsPerCondition, 'summary.runs', `${runsPerCondition}`);
    requireConfig(summary.passCount === passCount, 'summary.passCount', `${passCount}`);
    requireConfig(Number.isFinite(summary.passRate) && summary.passRate >= 0 && summary.passRate <= 1,
      'summary.passRate', 'a finite number from 0 through 1');
    requireConfig(summary.passRate === passCount / runsPerCondition,
      'summary.passRate', `${passCount / runsPerCondition}`);
    matrix.push({ ...dimensions, ...summary });
  }

  await onMatrix?.(matrix);
  const report = buildReport(true);
  await artifact.persist(report);
  return { report, artifactPath: artifact.path, allPassed: report.failingConditions.length === 0 };
}
