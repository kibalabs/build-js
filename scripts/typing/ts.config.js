import fs from 'node:fs';

const baseTsConfig = JSON.parse(fs.readFileSync(new URL('./tsconfig.base.json', import.meta.url), 'utf8'));

export const buildTsConfig = () => {
  return {
    compilerOptions: {
      ...baseTsConfig.compilerOptions,
      declaration: true,
      declarationMap: true,
      outDir: 'lib',
    },
  };
};
