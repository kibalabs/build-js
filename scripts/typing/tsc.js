import path from 'node:path';

import { API, DiagnosticCategory, flattenDiagnosticMessage, sortAndDeduplicateDiagnostics } from 'typescript/sync';

const toDiagnostic = (diagnostic) => ({
  filePath: diagnostic.fileName ? path.relative(process.cwd(), diagnostic.fileName) : null,
  line: diagnostic.startPosition ? diagnostic.startPosition.line + 1 : 0,
  column: diagnostic.startPosition ? diagnostic.startPosition.character + 1 : 0,
  category: DiagnosticCategory[diagnostic.category].toLowerCase(),
  code: diagnostic.code,
  messageLines: flattenDiagnosticMessage(diagnostic, '\n').split('\n').map((messageLine) => messageLine.trim()),
});

export const runTsc = (filePaths, compilerOptions) => {
  const api = new API({ cwd: process.cwd() });
  try {
    const parsedConfig = api.parseJsonConfigFileContent({ compilerOptions, files: filePaths }, { configDirectory: process.cwd() });
    const program = api.createProgram(parsedConfig.fileNames, parsedConfig.options, { configFileParsingDiagnostics: parsedConfig.errors });
    const diagnostics = [
      ...program.getProgramDiagnostics(),
      ...program.getGlobalDiagnostics(),
      ...program.getSyntacticDiagnostics(),
      ...program.getSemanticDiagnostics(),
      ...(parsedConfig.options.declaration ? program.getDeclarationDiagnostics() : []),
      ...(parsedConfig.options.noEmit ? [] : program.emit().diagnostics),
    ];
    return sortAndDeduplicateDiagnostics(diagnostics).map(toDiagnostic);
  } finally {
    api.close();
  }
};
