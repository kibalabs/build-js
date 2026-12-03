
export default (config) => {
  const newConfig = config;
  newConfig.oxlintConfigOverride = {
    rules: {
      'no-console': 'off',
      'class-methods-use-this': 'off',
    },
  };
  return newConfig;
};
