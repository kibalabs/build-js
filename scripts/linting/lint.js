import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import chalk from 'chalk';
import stylelint from 'stylelint';

import { buildParams } from '../util.js';
import { buildOxlintConfig } from './oxlint.config.js';
import { buildStylelintConfig } from './stylelint.config.js';

const getOxlintPath = () => path.join(path.dirname(fileURLToPath(import.meta.resolve('oxlint/package.json'))), 'bin', 'oxlint');
const getOxfmtPath = () => path.join(path.dirname(fileURLToPath(import.meta.resolve('oxfmt/package.json'))), 'bin', 'oxfmt');

// NOTE(krishan711): oxlint reports rules as `plugin(rule)`, e.g. `eslint(no-console)` or `import(no-cycle)`, this matches the names used in the config
const getRuleName = (code) => {
  const match = /^(.+)\((.+)\)$/.exec(code || '');
  if (!match) {
    return code || 'general';
  }
  return match[1] === 'eslint' ? match[2] : `${match[1]}/${match[2]}`;
};

const runOxlintPass = (configPath, workingDirectory, shouldFix) => {
  const result = spawnSync(
    process.execPath,
    [getOxlintPath(), '--config', configPath, '--format', 'json', '--report-unused-disable-directives', ...(shouldFix ? ['--fix'] : []), '.'],
    {
      cwd: workingDirectory,
      encoding: 'utf8',
      maxBuffer: 256 * 1024 * 1024,
    },
  );
  let output;
  try {
    output = JSON.parse(result.stdout);
  } catch {
    throw new Error(`oxlint failed with exit code ${result.status}: ${result.stdout}${result.stderr}`);
  }
  return output.diagnostics.map((diagnostic) => {
    const span = diagnostic.labels?.[0]?.span;
    return {
      filePath: path.resolve(workingDirectory, diagnostic.filename),
      line: span?.line || 0,
      column: span?.column || 0,
      rule: getRuleName(diagnostic.code),
      message: diagnostic.help ? `${diagnostic.message} (${diagnostic.help})` : diagnostic.message,
      severity: diagnostic.severity === 'error' ? 'error' : 'warning',
    };
  });
};

const runOxlint = (oxlintConfig, shouldFix, workingDirectory) => {
  // NOTE(krishan711): the config lives in the project because oxlint resolves ignorePatterns relative to the config file
  const configPath = path.join(workingDirectory, `.oxlintrc.${process.pid}.json`);
  fs.writeFileSync(configPath, JSON.stringify(oxlintConfig));
  try {
    let messages = runOxlintPass(configPath, workingDirectory, shouldFix);
    // NOTE(krishan711): oxlint skips fixes that overlap within a run so this repeats them like eslint does
    for (let pass = 1; shouldFix && pass < 10; pass += 1) {
      const previousCount = messages.length;
      messages = runOxlintPass(configPath, workingDirectory, true);
      if (messages.length >= previousCount) {
        break;
      }
    }
    return messages;
  } finally {
    fs.rmSync(configPath, { force: true });
  }
};

const runOxfmtCommand = (configPath, workingDirectory, shouldWrite) => {
  const result = spawnSync(
    process.execPath,
    [getOxfmtPath(), '--config', configPath, shouldWrite ? '--write' : '--list-different', '--no-error-on-unmatched-pattern', '**/*.{js,jsx,ts,tsx}'],
    {
      cwd: workingDirectory,
      encoding: 'utf8',
      maxBuffer: 256 * 1024 * 1024,
    },
  );
  if (result.status !== 0 && (shouldWrite || result.status !== 1)) {
    throw new Error(`oxfmt failed with exit code ${result.status}: ${result.stdout}${result.stderr}`);
  }
  if (result.status === 0) {
    return [];
  }
  return result.stdout
    .split('\n')
    .filter((line) => line.trim())
    .map((filePath) => ({
      filePath: path.resolve(workingDirectory, filePath.trim()),
      line: 1,
      column: 1,
      rule: 'format',
      message: 'File needs to be formatted',
      severity: 'error',
    }));
};

const runOxfmt = (ignorePatterns, shouldFix, workingDirectory) => {
  // NOTE(krishan711): the config lives in the project because oxfmt resolves ignorePatterns relative to the config file
  const configPath = path.join(workingDirectory, `.oxfmtrc.${process.pid}.json`);
  const formatConfig = JSON.parse(fs.readFileSync(new URL('./oxfmt.config.json', import.meta.url), 'utf8'));
  fs.writeFileSync(configPath, JSON.stringify({ ...formatConfig, ignorePatterns }));
  try {
    let messages = runOxfmtCommand(configPath, workingDirectory, false);
    // NOTE(krishan711): formatting some code (e.g. long method chains) once can still leave it needing another format
    for (let pass = 0; shouldFix && messages.length > 0 && pass < 3; pass += 1) {
      runOxfmtCommand(configPath, workingDirectory, true);
      messages = runOxfmtCommand(configPath, workingDirectory, false);
    }
    return messages;
  } finally {
    fs.rmSync(configPath, { force: true });
  }
};

const runStylelint = async (params, workingDirectory) => {
  const stylelintResult = await stylelint.lint({
    files: [`${workingDirectory}/src/**/*.css`, `${workingDirectory}/src/**/*.scss`],
    config: buildStylelintConfig(params),
    fix: !!params.fix,
    allowEmptyInput: true,
  });
  return stylelintResult.results.flatMap((result) =>
    result.warnings.map((warning) => ({
      filePath: result.source,
      line: warning.line || 0,
      column: warning.column || 0,
      endLine: warning.endLine,
      endColumn: warning.endColumn,
      rule: warning.rule || 'general',
      message: warning.text,
      severity: warning.severity === 'error' ? 'error' : 'warning',
    })),
  );
};

export const runLinting = async (inputParams = {}) => {
  const defaultParams = {
    configModifier: undefined,
    oxlintConfigOverride: undefined,
    stylelintConfigModifier: undefined,
    directory: undefined,
    outputFile: undefined,
    outputFileFormat: undefined,
    fix: false,
    skipStylelint: false,
  };
  const params = await buildParams(defaultParams, inputParams);
  if (params.eslintConfigOverride) {
    throw new Error(
      'eslintConfigOverride is no longer supported since linting moved to oxlint, use oxlintConfigOverride ({ rules, ignorePatterns, overrides }) instead',
    );
  }
  const workingDirectory = params.directory || process.cwd();

  const oxlintConfig = buildOxlintConfig(params);
  const oxlintMessages = runOxlint(oxlintConfig, params.fix, workingDirectory);
  const oxfmtMessages = runOxfmt(oxlintConfig.ignorePatterns, params.fix, workingDirectory);
  const stylelintMessages = params.skipStylelint ? null : await runStylelint(params, workingDirectory);

  console.log(formatMessages('Oxlint', oxlintMessages));
  console.log(formatMessages('Oxfmt', oxfmtMessages));
  if (stylelintMessages) {
    console.log(formatMessages('Stylelint', stylelintMessages));
  }

  if (params.outputFile) {
    const fileFormat = params.outputFileFormat || 'json';
    const allMessages = [...oxlintMessages, ...oxfmtMessages, ...(stylelintMessages || [])];
    let resultText;
    if (fileFormat === 'annotations') {
      resultText = JSON.stringify(allMessages.map(buildAnnotation));
    } else if (fileFormat === 'json') {
      resultText = JSON.stringify(allMessages);
    } else {
      throw new Error(`Unknown output file format '${fileFormat}', must be one of ['annotations', 'json']`);
    }
    console.log(`Saving lint results to ${params.outputFile}`);
    fs.writeFileSync(params.outputFile, resultText);
  }
};

const buildAnnotation = (message) => {
  const annotation = {
    path: path.relative(process.cwd(), message.filePath),
    start_line: message.line,
    end_line: message.endLine || message.line,
    message: `[${message.rule}] ${message.message}`,
    annotation_level: message.severity === 'error' ? 'failure' : 'warning',
  };
  if (annotation.start_line === annotation.end_line) {
    annotation.start_column = message.column;
    annotation.end_column = message.endColumn || message.column;
  }
  return annotation;
};

const getSummary = (errorCount, warningCount) => {
  let summary = '';
  if (errorCount) {
    summary += chalk.red(`${errorCount} errors`);
  }
  if (warningCount) {
    summary = summary ? `${summary} and ` : '';
    summary += chalk.yellow(`${warningCount} warnings`);
  }
  return summary;
};

const formatMessages = (label, messages) => {
  const fileMessagesMap = messages.reduce((accumulatedValue, message) => {
    const filePath = path.relative(process.cwd(), message.filePath);
    return { ...accumulatedValue, [filePath]: [...(accumulatedValue[filePath] || []), message] };
  }, {});
  let totalErrorCount = 0;
  let totalWarningCount = 0;
  let output = Object.entries(fileMessagesMap).reduce((accumulatedValue, [filePath, fileMessages]) => {
    const lines = fileMessages.map((message) => {
      const color = message.severity === 'error' ? chalk.red : chalk.yellow;
      const location = chalk.grey(`${filePath}:${message.line}:${message.column}`);
      return `${location} [${color(message.rule)}] ${message.message}`;
    });
    const errorCount = fileMessages.filter((message) => message.severity === 'error').length;
    totalErrorCount += errorCount;
    const warningCount = fileMessages.length - errorCount;
    totalWarningCount += warningCount;
    return `${accumulatedValue}\n${getSummary(errorCount, warningCount)} in ${filePath}\n${lines.join('\n')}\n`;
  }, '');
  output +=
    totalErrorCount || totalWarningCount
      ? `\n${chalk.blue(`[${label}]`)} Failed due to ${getSummary(totalErrorCount, totalWarningCount)}. Some may be fixable with --fix (${chalk.bold('make lint-fix')} if in a @kibalabs formatted repo).`
      : chalk.green(`[${label}] Passed.`);
  return output;
};
