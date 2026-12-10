export const createRuntimeConfigPlugin = ({
  vars = {},
}) => {
  let scriptContent = 'const GLOBAL = typeof window !== "undefined" ? window : global;\n';
  Object.keys(vars).forEach((key) => {
    // NOTE(krishan711): escape < so a value containing </script> can't end the inline script
    scriptContent += `GLOBAL.${key} = ${JSON.stringify(vars[key]).replace(/</g, '\\u003c')};\n`;
  });
  return {
    name: 'create-runtime-config',
    transformIndexHtml(html) {
      return html.replace('<body>', `<body><script>${scriptContent}</script>`);
    },
  };
};
