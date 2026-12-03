import { builtinRules } from 'eslint/use-at-your-own-risk';

// NOTE(krishan711): oxlint hasn't implemented camelcase so it runs through its js plugin support
export default {
  meta: { name: 'eslint-js' },
  rules: {
    camelcase: builtinRules.get('camelcase'),
  },
};
