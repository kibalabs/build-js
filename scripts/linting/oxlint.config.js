import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

import { removeUndefinedProperties } from '../util.js';


export const buildOxlintConfig = (inputParams = {}) => {
  const defaultParams = {
    oxlintConfigOverride: undefined,
  };
  const params = { ...defaultParams, ...removeUndefinedProperties(inputParams) };
  const baseConfig = JSON.parse(fs.readFileSync(new URL('./oxlint.rules.json', import.meta.url), 'utf8'));
  const configOverride = params.oxlintConfigOverride || {};
  return {
    ...baseConfig,
    // NOTE(krishan711): absolute paths so the plugins resolve from @kibalabs/build wherever the generated config is written. Our own rules use -js plugin names as oxlint reserves eslint, import and react for its native rules
    jsPlugins: [
      fileURLToPath(import.meta.resolve('@stylistic/eslint-plugin')),
      { name: 'eslint-js', specifier: fileURLToPath(new URL('./plugins/eslintJs.js', import.meta.url)) },
      { name: 'import-js', specifier: fileURLToPath(new URL('./plugins/importJs.js', import.meta.url)) },
      { name: 'react-js', specifier: fileURLToPath(new URL('./plugins/reactJs.js', import.meta.url)) },
    ],
    ignorePatterns: [...baseConfig.ignorePatterns, ...(configOverride.ignorePatterns || [])],
    rules: { ...baseConfig.rules, ...(configOverride.rules || {}) },
    overrides: [...baseConfig.overrides, ...(configOverride.overrides || [])],
  };
};
