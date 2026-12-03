import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

import { removeUndefinedProperties } from '../util.js';


const resolvePluginPath = (name) => fileURLToPath(import.meta.resolve(name));

export const buildOxlintConfig = (inputParams = {}) => {
  const defaultParams = {
    oxlintConfigOverride: undefined,
  };
  const params = { ...defaultParams, ...removeUndefinedProperties(inputParams) };
  const baseConfig = JSON.parse(fs.readFileSync(new URL('./oxlint.rules.json', import.meta.url), 'utf8'));
  const configOverride = params.oxlintConfigOverride || {};
  return {
    ...baseConfig,
    // NOTE(krishan711): absolute paths so the plugins resolve from @kibalabs/build wherever the generated config is written. The eslint versions of the import and react plugins are aliased as oxlint reserves their names for its own rules
    jsPlugins: [
      resolvePluginPath('@stylistic/eslint-plugin'),
      { name: 'eslint-js', specifier: fileURLToPath(new URL('./eslintCoreRulesPlugin.js', import.meta.url)) },
      { name: 'import-js', specifier: resolvePluginPath('eslint-plugin-import') },
      { name: 'react-js', specifier: resolvePluginPath('eslint-plugin-react') },
    ],
    ignorePatterns: [...baseConfig.ignorePatterns, ...(configOverride.ignorePatterns || [])],
    rules: { ...baseConfig.rules, ...(configOverride.rules || {}) },
    overrides: [...baseConfig.overrides, ...(configOverride.overrides || [])],
  };
};
