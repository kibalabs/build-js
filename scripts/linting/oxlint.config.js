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
    // NOTE(krishan711): an absolute path so the plugin resolves from @kibalabs/build wherever the generated config is written
    jsPlugins: [fileURLToPath(import.meta.resolve('@stylistic/eslint-plugin'))],
    ignorePatterns: [...baseConfig.ignorePatterns, ...(configOverride.ignorePatterns || [])],
    rules: { ...baseConfig.rules, ...(configOverride.rules || {}) },
    overrides: [...baseConfig.overrides, ...(configOverride.overrides || [])],
  };
};
