import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { styleText } from 'node:util';

import stylelint from 'stylelint';

import { buildOxlintConfig } from './oxlint.config.js';
import { buildStylelintConfig } from './stylelint.config.js';
import { buildTsConfig } from '../typing/ts.config.js';
import { buildParams } from '../util.js';


const getOxlintPath = () => path.join(path.dirname(fileURLToPath(import.meta.resolve('oxlint/package.json'))), 'bin', 'oxlint');
const getTsgolintPath = () => path.join(path.dirname(fileURLToPath(import.meta.resolve('oxlint-tsgolint/package.json'))), 'bin', 'tsgolint.js');

// NOTE(krishan711): oxlint reports rules as `plugin(rule)`, e.g. `eslint(no-console)` or `import(no-cycle)`, this matches the names used in the config
const getRuleName = (code) => {
  const match = /^(.+)\((.+)\)$/.exec(code || '');
  if (!match) {
    return code || 'general';
  }
  return match[1] === 'eslint' ? match[2] : `${match[1]}/${match[2]}`;
};

const runOxlintPass = (configPath, workingDirectory, shouldFix) => {
  const result = spawnSync(process.execPath, [getOxlintPath(), '--config', configPath, '--type-aware', '--format', 'json', '--report-unused-disable-directives', ...(shouldFix ? ['--fix'] : []), '.'], {
    cwd: workingDirectory,
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
    env: { ...process.env, OXLINT_TSGOLINT_PATH: getTsgolintPath() },
  });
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

// NOTE(krishan711): type-aware rules ignore oxlint's --tsconfig and use the nearest tsconfig.json, so projects without one get the type-check options for the duration of the lint
const writeTsConfigIfMissing = (workingDirectory) => {
  const tsConfigPath = path.join(workingDirectory, 'tsconfig.json');
  const tsConfigText = JSON.stringify({
    compilerOptions: { ...buildTsConfig().compilerOptions, rootDir: workingDirectory, outDir: path.join(workingDirectory, 'lib'), noEmit: true },
    exclude: ['node_modules', 'dist', 'build', 'lib'],
  });
  if (fs.existsSync(tsConfigPath) && fs.readFileSync(tsConfigPath, 'utf8') !== tsConfigText) {
    return null;
  }
  fs.writeFileSync(tsConfigPath, tsConfigText);
  return tsConfigPath;
};

const runOxlint = (params, workingDirectory) => {
  // NOTE(krishan711): the config lives in the project because oxlint resolves ignorePatterns relative to the config file
  const configPath = path.join(workingDirectory, `.oxlintrc.${process.pid}.json`);
  fs.writeFileSync(configPath, JSON.stringify(buildOxlintConfig(params)));
  const tsConfigPath = writeTsConfigIfMissing(workingDirectory);
  const removeTemporaryFiles = () => {
    fs.rmSync(configPath, { force: true });
    if (tsConfigPath) {
      fs.rmSync(tsConfigPath, { force: true });
    }
  };
  // NOTE(krishan711): without a handler node dies on ctrl-c straight away (even inside spawnSync) and leaves these files in the project
  const onSignal = (signal) => {
    removeTemporaryFiles();
    process.exit(128 + os.constants.signals[signal]);
  };
  process.once('SIGINT', onSignal);
  process.once('SIGTERM', onSignal);
  try {
    let messages = runOxlintPass(configPath, workingDirectory, false);
    // NOTE(krishan711): oxlint skips overlapping fixes and doesn't fix problems its own fixes create, so this repeats them like eslint does
    for (let pass = 0; params.fix && pass < 10; pass += 1) {
      runOxlintPass(configPath, workingDirectory, true);
      const previousMessages = messages;
      messages = runOxlintPass(configPath, workingDirectory, false);
      if (JSON.stringify(messages) === JSON.stringify(previousMessages)) {
        break;
      }
    }
    return messages;
  } finally {
    removeTemporaryFiles();
  }
};

const runStylelint = async (params, workingDirectory) => {
  // NOTE(krishan711): with --directory the styles are under that directory, otherwise under the project's src
  const stylesDirectory = params.directory ? workingDirectory : path.join(workingDirectory, 'src');
  const stylelintResult = await stylelint.lint({
    files: [
      `${stylesDirectory}/**/*.css`,
      `${stylesDirectory}/**/*.scss`,
    ],
    config: buildStylelintConfig(params),
    fix: !!params.fix,
    allowEmptyInput: true,
  });
  return stylelintResult.results.flatMap((result) => result.warnings.map((warning) => ({
    filePath: result.source,
    line: warning.line || 0,
    column: warning.column || 0,
    endLine: warning.endLine,
    endColumn: warning.endColumn,
    rule: warning.rule || 'general',
    message: warning.text,
    severity: warning.severity === 'error' ? 'error' : 'warning',
  })));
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
    throw new Error('eslintConfigOverride is no longer supported since linting moved to oxlint, use oxlintConfigOverride ({ rules, ignorePatterns, overrides }) instead');
  }
  const workingDirectory = path.resolve(params.directory || process.cwd());

  const oxlintMessages = runOxlint(params, workingDirectory);
  const stylelintMessages = params.skipStylelint ? null : await runStylelint(params, workingDirectory);

  console.log(formatMessages('Oxlint', oxlintMessages));
  if (stylelintMessages) {
    console.log(formatMessages('Stylelint', stylelintMessages));
  }

  if (params.outputFile) {
    const fileFormat = params.outputFileFormat || 'json';
    const allMessages = [...oxlintMessages, ...(stylelintMessages || [])];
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
  // NOTE(krishan711): CI writes an output file and decides pass/fail from its annotations, so it needs exit 0 to upload them
  if (!params.outputFile && [...oxlintMessages, ...(stylelintMessages || [])].some((message) => message.severity === 'error')) {
    process.exitCode = 1;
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
    summary += styleText('red', `${errorCount} errors`);
  }
  if (warningCount) {
    summary = summary ? `${summary} and ` : '';
    summary += styleText('yellow', `${warningCount} warnings`);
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
      const location = styleText('gray', `${filePath}:${message.line}:${message.column}`);
      return `${location} [${styleText(message.severity === 'error' ? 'red' : 'yellow', message.rule)}] ${message.message}`;
    });
    const errorCount = fileMessages.filter((message) => message.severity === 'error').length;
    totalErrorCount += errorCount;
    const warningCount = fileMessages.length - errorCount;
    totalWarningCount += warningCount;
    return `${accumulatedValue}\n${getSummary(errorCount, warningCount)} in ${filePath}\n${lines.join('\n')}\n`;
  }, '');
  output += (totalErrorCount || totalWarningCount) ? `\n${styleText('blue', `[${label}]`)} Failed due to ${getSummary(totalErrorCount, totalWarningCount)}. Some may be fixable with --fix (${styleText('bold', 'make lint-fix')} if in a @kibalabs formatted repo).` : styleText('green', `[${label}] Passed.`);
  return output;
};
