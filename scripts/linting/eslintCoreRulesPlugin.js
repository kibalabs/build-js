import { builtinRules } from 'eslint/use-at-your-own-risk';

// NOTE(krishan711): oxlint hasn't implemented these core eslint rules so they run through its js plugin support
export default {
  meta: { name: 'eslint-js' },
  rules: {
    camelcase: builtinRules.get('camelcase'),
    'consistent-return': builtinRules.get('consistent-return'),
  },
};
