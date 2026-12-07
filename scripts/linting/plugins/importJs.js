import order from '../rules/importOrder.js';
import noExtraneousDependencies from '../rules/noExtraneousDependencies.js';

export default {
  meta: { name: 'import-js' },
  rules: {
    order,
    'no-extraneous-dependencies': noExtraneousDependencies,
  },
};
