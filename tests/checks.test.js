import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { createRuntimeConfigPlugin } from '../scripts/react-app-vite/createRuntimeConfigPlugin.js';
import { GitHubAnnotationsFormatter } from '../scripts/typing/type.js';

const scriptPath = (relativePath) => fileURLToPath(new URL(`../scripts/${relativePath}`, import.meta.url));

const withProject = (files, callback) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'kiba-checks-'));
  try {
    fs.writeFileSync(path.join(directory, 'package.json'), JSON.stringify({ name: 'fixture', version: '0.0.1', type: 'module' }));
    Object.entries(files).forEach(([filePath, content]) => {
      fs.mkdirSync(path.dirname(path.join(directory, filePath)), { recursive: true });
      fs.writeFileSync(path.join(directory, filePath), content);
    });
    return callback(directory);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
};

const run = (directory, script, args = [], env = {}) => spawnSync(process.execPath, [scriptPath(script), ...args], { cwd: directory, encoding: 'utf8', env: { ...process.env, ...env } });

describe('lint', () => {
  const files = { 'src/index.ts': 'export const value = 1\n' };

  it('fails locally when there are errors', () => {
    withProject(files, (directory) => {
      assert.equal(run(directory, 'linting/run.js', ['--skip-stylelint']).status, 1);
    });
  });

  it('exits 0 when writing an output file so CI can upload the annotations', () => {
    withProject(files, (directory) => {
      assert.equal(run(directory, 'linting/run.js', ['--skip-stylelint', '--output-file', 'results.json', '--output-file-format', 'annotations']).status, 0);
      assert.ok(JSON.parse(fs.readFileSync(path.join(directory, 'results.json'), 'utf8')).length > 0);
    });
  });

  it('lints styles in the given directory', () => {
    withProject({ 'src/index.ts': 'export const value = 1;\n', 'src/styles.scss': '.a { colr: red; }\n' }, (directory) => {
      const result = run(directory, 'linting/run.js', ['--directory', './src', '--output-file', 'results.json', '--output-file-format', 'json']);
      assert.equal(result.status, 0);
      const rules = JSON.parse(fs.readFileSync(path.join(directory, 'results.json'), 'utf8')).map((message) => message.rule);
      assert.ok(rules.includes('property-no-unknown'), `got ${rules}`);
    });
  });
});

describe('type-check', () => {
  const files = { 'src/index.ts': 'export const value: number = \'x\';\n' };

  it('fails locally when there are errors', () => {
    withProject(files, (directory) => {
      assert.equal(run(directory, 'typing/run.js').status, 1);
    });
  });

  it('exits 0 when writing an output file so CI can upload the annotations', () => {
    withProject(files, (directory) => {
      assert.equal(run(directory, 'typing/run.js', ['--output-file', 'results.json', '--output-file-format', 'annotations']).status, 0);
      assert.equal(JSON.parse(fs.readFileSync(path.join(directory, 'results.json'), 'utf8')).length, 1);
    });
  });

  it('reports errors without a file against package.json', () => {
    const annotations = JSON.parse(new GitHubAnnotationsFormatter().format([{ filePath: null, line: 0, column: 0, category: 'error', code: 5023, messageLines: ['Unknown compiler option'] }]));
    assert.deepEqual(annotations, [{ path: 'package.json', start_line: 1, end_line: 1, message: 'Unknown compiler option', annotation_level: 'failure' }]);
  });
});

describe('build-module-rolldown', () => {
  it('fails when the type declarations have errors', () => {
    withProject({ 'src/index.ts': 'export const value: number = \'x\';\n' }, (directory) => {
      const result = run(directory, 'module-rolldown/run.js', [], { NODE_ENV: 'production' });
      assert.equal(result.status, 1);
      assert.match(result.stderr, /Generating type declarations failed/);
    });
  });
});

describe('createRuntimeConfigPlugin', () => {
  it('escapes values so they cannot end the inline script', () => {
    const html = createRuntimeConfigPlugin({ vars: { KRT_VALUE: '</script><script>alert(1)</script>' } }).transformIndexHtml('<body></body>');
    assert.ok(!html.includes('</script><script>alert'), html);
    assert.match(html, /\\u003c\/script>/);
  });
});
