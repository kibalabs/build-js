import fs from 'node:fs';
import { builtinModules } from 'node:module';
import path from 'node:path';

const BUILTIN_MODULES = new Set(builtinModules);
const DEPENDENCY_FIELDS = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies'];

const packageJsonCache = new Map();

const readPackageJson = (filePath) => {
  if (!packageJsonCache.has(filePath)) {
    let packageJson = null;
    try {
      packageJson = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    } catch {
      packageJson = null;
    }
    packageJsonCache.set(filePath, packageJson);
  }
  return packageJsonCache.get(filePath);
};

const findUp = (directory, getCandidate) => {
  let currentDirectory = directory;
  while (true) {
    const candidate = getCandidate(currentDirectory);
    if (candidate) {
      return candidate;
    }
    const parentDirectory = path.dirname(currentDirectory);
    if (parentDirectory === currentDirectory) {
      return null;
    }
    currentDirectory = parentDirectory;
  }
};

const getPackageName = (name) => {
  const [first, second] = name.split('/');
  return first.startsWith('@') ? `${first}/${second}` : first;
};

const getDeclaredDependencies = (packageJson) => {
  const dependencies = new Set(DEPENDENCY_FIELDS.flatMap((field) => Object.keys(packageJson[field] || {})));
  (packageJson.bundleDependencies || packageJson.bundledDependencies || []).forEach((name) => dependencies.add(name));
  return dependencies;
};

const isTypeOnly = (node) => node.importKind === 'type' || node.exportKind === 'type' || (node.specifiers?.length > 0 && node.specifiers.every((specifier) => specifier.importKind === 'type'));

export default {
  meta: {
    type: 'problem',
    schema: [],
  },
  create(context) {
    const fileDirectory = path.dirname(context.physicalFilename || context.filename);
    const ownPackageJsonPath = findUp(fileDirectory, (directory) => {
      const candidate = path.join(directory, 'package.json');
      return fs.existsSync(candidate) ? candidate : null;
    });
    const ownPackageJson = ownPackageJsonPath ? readPackageJson(ownPackageJsonPath) : null;
    if (!ownPackageJson) {
      return {};
    }
    const declaredDependencies = getDeclaredDependencies(ownPackageJson);

    const check = (node, sourceNode) => {
      if (!sourceNode || sourceNode.type !== 'Literal' || typeof sourceNode.value !== 'string' || isTypeOnly(node)) {
        return;
      }
      const name = sourceNode.value;
      if (name.startsWith('node:') || BUILTIN_MODULES.has(name.split('/')[0]) || !(/^\w/u.test(name) || /^@[^/]+\/?[^/]+/u.test(name))) {
        return;
      }
      const packageName = getPackageName(name);
      if (declaredDependencies.has(packageName)) {
        return;
      }
      const installedPackageJsonPath = findUp(fileDirectory, (directory) => {
        const candidate = path.join(directory, 'node_modules', packageName, 'package.json');
        return fs.existsSync(candidate) ? candidate : null;
      });
      if (!installedPackageJsonPath) {
        return;
      }
      const realName = readPackageJson(installedPackageJsonPath)?.name;
      if (realName && declaredDependencies.has(realName)) {
        return;
      }
      context.report({ node, message: `'${realName || packageName}' should be listed in the project's dependencies. Run 'npm i -S ${realName || packageName}' to add it` });
    };

    return {
      ImportDeclaration(node) {
        check(node, node.source);
      },
      'ExportNamedDeclaration, ExportAllDeclaration': function (node) {
        check(node, node.source);
      },
      ImportExpression(node) {
        check(node, node.source);
      },
      CallExpression(node) {
        if (node.callee.type === 'Identifier' && node.callee.name === 'require' && node.arguments.length === 1) {
          check(node, node.arguments[0]);
        }
      },
    };
  },
};
