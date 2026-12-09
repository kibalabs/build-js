
export default (config) => {
  const newConfig = config;
  newConfig.oxlintConfigOverride = {
    rules: {
      'no-console': 'off',
      'class-methods-use-this': 'off',
    },
    overrides: [{
      // NOTE(krishan711): node:test runs the promises describe and it return
      files: ['tests/**/*'],
      rules: {
        'typescript/no-floating-promises': 'off',
      },
    }],
  };
  return newConfig;
};
