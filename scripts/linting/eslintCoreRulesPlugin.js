import { builtinRules } from 'eslint/use-at-your-own-risk';

// NOTE(krishan711): oxlint hasn't implemented these core eslint rules so they run through its js plugin support
const RULE_NAMES = [
  'camelcase',
  'consistent-return',
  'dot-notation',
  'no-irregular-whitespace',
  'no-misleading-character-class',
  'no-restricted-exports',
  'no-restricted-syntax',
  'no-undef-init',
  'no-unreachable-loop',
  'sort-imports',
];

export default {
  meta: { name: 'eslint-js' },
  rules: Object.fromEntries(RULE_NAMES.map((ruleName) => [ruleName, builtinRules.get(ruleName)])),
};
