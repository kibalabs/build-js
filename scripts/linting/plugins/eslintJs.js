import camelcase from '../rules/camelcase.js';
import consistentReturn from '../rules/consistentReturn.js';

export default {
  meta: { name: 'eslint-js' },
  rules: {
    camelcase,
    'consistent-return': consistentReturn,
  },
};
