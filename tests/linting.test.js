import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const oxlintPath = path.join(path.dirname(fileURLToPath(import.meta.resolve('oxlint/package.json'))), 'bin', 'oxlint');
const pluginPath = (name) => fileURLToPath(new URL(`../scripts/linting/plugins/${name}.js`, import.meta.url));

const lint = (rule, files, { shouldFix = false, packageJson = { name: 'fixture' }, installedPackages = [] } = {}) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'kiba-lint-'));
  try {
    fs.writeFileSync(path.join(directory, 'package.json'), JSON.stringify(packageJson));
    installedPackages.forEach((name) => {
      fs.mkdirSync(path.join(directory, 'node_modules', name), { recursive: true });
      fs.writeFileSync(path.join(directory, 'node_modules', name, 'package.json'), JSON.stringify({ name }));
    });
    Object.entries(files).forEach(([fileName, content]) => fs.writeFileSync(path.join(directory, fileName), content));
    const config = {
      jsPlugins: ['eslint-js', 'import-js', 'react-js'].map((name) => ({ name, specifier: pluginPath(name.replace('-js', 'Js')) })),
      categories: { correctness: 'off' },
      rules: { [rule]: 'error' },
    };
    fs.writeFileSync(path.join(directory, '.oxlintrc.json'), JSON.stringify(config));
    const result = spawnSync(process.execPath, [oxlintPath, '--config', '.oxlintrc.json', '--format', 'json', ...(shouldFix ? ['--fix'] : []), ...Object.keys(files)], { cwd: directory, encoding: 'utf8' });
    const diagnostics = JSON.parse(result.stdout).diagnostics.map((diagnostic) => `${diagnostic.filename}:${diagnostic.labels[0].span.line} ${diagnostic.message}`);
    const contents = Object.fromEntries(Object.keys(files).map((fileName) => [fileName, fs.readFileSync(path.join(directory, fileName), 'utf8')]));
    return { diagnostics, contents };
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
};

describe('eslint-js/camelcase', () => {
  it('reports snake_case declarations, imports and their references but not properties', () => {
    const { diagnostics } = lint('eslint-js/camelcase', {
      'a.ts': 'import { some_thing } from \'x\';\nconst my_value = some_thing;\nconst MAX_VALUE = 1;\nexport const result = { snake_key: my_value, MAX_VALUE };\n',
    });
    assert.deepEqual(diagnostics.sort(), [
      'a.ts:1 Identifier \'some_thing\' is not in camel case.',
      'a.ts:2 Identifier \'my_value\' is not in camel case.',
      'a.ts:2 Identifier \'some_thing\' is not in camel case.',
      'a.ts:4 Identifier \'my_value\' is not in camel case.',
    ]);
  });
});

describe('eslint-js/consistent-return', () => {
  it('reports mixed and missing return values', () => {
    const { diagnostics } = lint('eslint-js/consistent-return', {
      'a.ts': 'export function getValue(a: boolean): number | undefined {\n  if (a) {\n    return 1;\n  }\n  return;\n}\nexport const getOther = (a: boolean): number | undefined => {\n  if (a) {\n    return 1;\n  }\n};\nexport function getBoth(a: boolean): number {\n  if (a) {\n    return 1;\n  }\n  return 2;\n}\n',
    });
    assert.deepEqual(diagnostics, [
      'a.ts:5 Function \'getValue\' expected a return value.',
      'a.ts:7 Expected to return a value at the end of arrow function \'getOther\'.',
    ]);
  });
});

describe('import-js/order', () => {
  const unordered = 'import { b } from \'./b\';\nimport fs from \'node:fs\';\nimport React from \'react\';\nimport { z } from \'zod\';\nimport { thing } from \'@src/thing\';\n\nexport const values = [b, fs, React, z, thing];\n';

  it('reports imports out of order and missing blank lines', () => {
    const { diagnostics } = lint('import-js/order', { 'a.ts': unordered });
    assert.deepEqual(diagnostics.sort(), [
      'a.ts:1 There should be at least one empty line between import groups',
      'a.ts:1 `./b` import should occur after import of `@src/thing`',
      'a.ts:2 There should be at least one empty line between import groups',
      'a.ts:3 There should be at least one empty line between import groups',
      'a.ts:4 There should be at least one empty line between import groups',
    ]);
  });

  it('fixes the order and blank lines', () => {
    let contents = { 'a.ts': unordered };
    for (let pass = 0; pass < 10; pass += 1) {
      ({ contents } = lint('import-js/order', contents, { shouldFix: true }));
    }
    assert.equal(contents['a.ts'], 'import fs from \'node:fs\';\n\nimport React from \'react\';\n\nimport { z } from \'zod\';\n\nimport { thing } from \'@src/thing\';\n\nimport { b } from \'./b\';\n\nexport const values = [b, fs, React, z, thing];\n');
    assert.deepEqual(lint('import-js/order', contents).diagnostics, []);
  });

  it('puts shorter relative paths first within a group', () => {
    const { diagnostics } = lint('import-js/order', { 'a.ts': 'import { a } from \'../../a\';\nimport { b } from \'./b\';\n\nexport const values = [a, b];\n' });
    assert.deepEqual(diagnostics, ['a.ts:2 `./b` import should occur before import of `../../a`']);
  });
});

describe('import-js/no-extraneous-dependencies', () => {
  it('reports installed packages missing from package.json', () => {
    const { diagnostics } = lint('import-js/no-extraneous-dependencies', {
      'a.ts': 'import { a } from \'declared\';\nimport { b } from \'undeclared/sub\';\nimport { c } from \'@scope/dev\';\nimport type { D } from \'types-only\';\nimport { e } from \'not-installed\';\nimport fs from \'node:fs\';\n\nexport const values: D[] = [a, b, c, e, fs];\n',
    }, {
      packageJson: { name: 'fixture', dependencies: { declared: '1' }, devDependencies: { '@scope/dev': '1' } },
      installedPackages: ['declared', 'undeclared', '@scope/dev', 'types-only'],
    });
    assert.deepEqual(diagnostics, ['a.ts:2 \'undeclared\' should be listed in the project\'s dependencies. Run \'npm i -S undeclared\' to add it']);
  });
});

describe('react-js/no-unused-prop-types', () => {
  it('reports props of components that are never read', () => {
    const { diagnostics } = lint('react-js/no-unused-prop-types', {
      'a.tsx': `import React from 'react';

interface IBaseProps {
  id: string;
}

interface IThingProps extends IBaseProps {
  name: string;
  title?: string;
  isShown: boolean;
}

export function Thing(props: IThingProps): React.ReactElement {
  const { title } = props;
  return <div id={props.id}>{props.name}{title}</div>;
}

interface IOtherProps {
  label: string;
}

export const Other = React.memo((props: IOtherProps): React.ReactElement => <div {...props} />);

interface IUnusedParamProps {
  value: string;
}

export function UnusedParam(_props: IUnusedParamProps): React.ReactElement {
  return <div />;
}
`,
    });
    assert.deepEqual(diagnostics, ['a.tsx:10 \'isShown\' PropType is defined but prop is never used']);
  });
});

describe('lint', () => {
  it('reports floating promises and import cycles in a project without a tsconfig', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'kiba-lint-'));
    try {
      fs.mkdirSync(path.join(directory, 'src'));
      fs.writeFileSync(path.join(directory, 'package.json'), JSON.stringify({ name: 'fixture' }));
      fs.writeFileSync(path.join(directory, 'src', 'a.ts'), 'import { getB } from \'./b\';\n\nexport const loadA = async (): Promise<number> => 1;\n\nexport const run = (): void => {\n  loadA();\n  getB();\n};\n');
      fs.writeFileSync(path.join(directory, 'src', 'b.ts'), 'import { loadA } from \'./a\';\n\nexport const getB = (): Promise<number> => loadA();\n');
      const runPath = fileURLToPath(new URL('../scripts/linting/run.js', import.meta.url));
      spawnSync(process.execPath, [runPath, '--skip-stylelint', '--output-file', 'results.json', '--output-file-format', 'json'], { cwd: directory, encoding: 'utf8' });
      const results = JSON.parse(fs.readFileSync(path.join(directory, 'results.json'), 'utf8'));
      const findings = results.map((result) => `${path.basename(result.filePath)}:${result.line} ${result.rule}`).sort();
      assert.deepEqual(findings, [
        'a.ts:1 import/no-cycle',
        'a.ts:6 typescript/no-floating-promises',
        'a.ts:7 typescript/no-floating-promises',
        'b.ts:1 import/no-cycle',
      ]);
      assert.equal(fs.existsSync(path.join(directory, 'tsconfig.json')), false);
    } finally {
      fs.rmSync(directory, { recursive: true, force: true });
    }
  });
});
