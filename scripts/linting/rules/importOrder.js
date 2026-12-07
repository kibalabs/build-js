import { builtinModules } from 'node:module';

// NOTE(krishan711): eslint-plugin-import's order with our config: builtin, react, react-dom, external, internal (@src/**), then everything else, alphabetized and separated by blank lines
const BUILTIN_MODULES = new Set(builtinModules);

const getImportType = (name) => {
  if (name.startsWith('/')) {
    return 'absolute';
  }
  if (name.startsWith('node:') || BUILTIN_MODULES.has(name.split('/')[0])) {
    return 'builtin';
  }
  if (/^\.\.$|^\.\.[\\/]/u.test(name) || ['.', './', './index', './index.js'].includes(name) || /^\.[\\/]/u.test(name)) {
    return 'relative';
  }
  if (/^\w/u.test(name) || /^@[^/]+\/?[^/]+/u.test(name)) {
    return 'external';
  }
  return 'unknown';
};

const getRank = (name) => {
  const importType = getImportType(name);
  if (importType === 'builtin') {
    return 0;
  }
  if (name === 'react') {
    return 1.8;
  }
  if (name === 'react-dom') {
    return 1.9;
  }
  if (name.startsWith('@src/')) {
    return 4;
  }
  if (importType === 'external') {
    return 2;
  }
  return 6;
};

const compareNames = (nameA, nameB) => {
  const valueA = nameA.toLowerCase();
  const valueB = nameB.toLowerCase();
  const compareStrings = (a, b) => (a < b ? -1 : (a > b ? 1 : 0));
  if (!valueA.includes('/') && !valueB.includes('/')) {
    return compareStrings(valueA, valueB);
  }
  const partsA = valueA.split('/');
  const partsB = valueB.split('/');
  let result = 0;
  for (let index = 0; index < Math.min(partsA.length, partsB.length); index += 1) {
    if (index === 0 && ['.', '..'].includes(partsA[0]) && ['.', '..'].includes(partsB[0])) {
      if (partsA[0] !== partsB[0]) {
        break;
      }
    } else {
      result = compareStrings(partsA[index], partsB[index]);
      if (result) {
        break;
      }
    }
  }
  if (!result && partsA.length !== partsB.length) {
    result = partsA.length < partsB.length ? -1 : 1;
  }
  return result;
};

const getDescription = (entry) => (entry.node.importKind === 'type' ? 'type import' : 'import');

const getRequireName = (node) => {
  if (node.callee.type !== 'Identifier' || node.callee.name !== 'require' || node.arguments.length !== 1) {
    return null;
  }
  const [argument] = node.arguments;
  return argument.type === 'Literal' && typeof argument.value === 'string' ? argument.value : null;
};

const getRequireStatement = (node) => {
  let current = node;
  while ((current.parent.type === 'MemberExpression' && current.parent.object === current) || (current.parent.type === 'CallExpression' && current.parent.callee === current)) {
    current = current.parent;
  }
  if (current.parent.type === 'VariableDeclarator' && current.parent.parent.type === 'VariableDeclaration' && current.parent.parent.parent.type === 'Program') {
    return current.parent.parent;
  }
  return null;
};

const findOutOfOrder = (entries, sortRanks) => {
  let maxRankEntry = entries[0];
  return entries.filter((entry) => {
    const isOutOfOrder = sortRanks.get(entry) < sortRanks.get(maxRankEntry);
    if (sortRanks.get(maxRankEntry) < sortRanks.get(entry)) {
      maxRankEntry = entry;
    }
    return isOutOfOrder;
  });
};

export default {
  meta: {
    type: 'suggestion',
    fixable: 'code',
    schema: [],
  },
  create(context) {
    const { sourceCode } = context;
    const entries = [];

    const getLineRange = (node) => {
      const start = node.range[0] - node.loc.start.column;
      const lineEnd = sourceCode.text.indexOf('\n', node.range[1]);
      return [start, lineEnd === -1 ? sourceCode.text.length : lineEnd + 1];
    };

    const canMove = (first, second) => {
      const [startIndex, endIndex] = [first, second].map((entry) => sourceCode.ast.body.indexOf(entry.statement)).sort((a, b) => a - b);
      const between = sourceCode.ast.body.slice(startIndex, endIndex + 1);
      return between.every((statement) => statement.type === 'ImportDeclaration' || (statement.type === 'VariableDeclaration' && entries.some((entry) => entry.statement === statement)))
        && [first, second].every((entry) => {
          const [lineStart, lineEnd] = getLineRange(entry.statement);
          return sourceCode.text.slice(lineStart, entry.statement.range[0]).trim() === '' && sourceCode.text.slice(entry.statement.range[1], lineEnd).trim() === '';
        });
    };

    const reportOutOfOrder = (orderedEntries, outOfOrderEntries, sortRanks, position) => {
      outOfOrderEntries.forEach((entry) => {
        const otherEntry = orderedEntries.find((candidate) => sortRanks.get(candidate) > sortRanks.get(entry));
        context.report({
          node: entry.node,
          message: `\`${entry.name}\` ${getDescription(entry)} should occur ${position} ${getDescription(otherEntry)} of \`${otherEntry.name}\``,
          fix: canMove(entry, otherEntry) ? (fixer) => {
            const [entryStart, entryEnd] = getLineRange(entry.statement);
            const entryText = sourceCode.text.slice(entryStart, entryEnd);
            const [otherStart, otherEnd] = getLineRange(otherEntry.statement);
            return [fixer.removeRange([entryStart, entryEnd]), fixer.insertTextAfterRange([otherStart, position === 'before' ? otherStart : otherEnd], entryText)];
          } : null,
        });
      });
    };

    const reportNewlines = () => {
      entries.slice(1).forEach((entry, index) => {
        const previousEntry = entries[index];
        const linesBetween = sourceCode.lines.slice(previousEntry.node.loc.end.line, entry.node.loc.start.line - 1);
        const emptyLineCount = linesBetween.filter((line) => !line.trim()).length;
        if (entry.rank !== previousEntry.rank && emptyLineCount === 0) {
          context.report({
            node: previousEntry.node,
            message: 'There should be at least one empty line between import groups',
            fix: (fixer) => fixer.insertTextAfterRange([previousEntry.statement.range[0], getLineRange(previousEntry.statement)[1] - 1], '\n'),
          });
        } else if (entry.rank === previousEntry.rank && emptyLineCount > 0) {
          const removeRange = [getLineRange(previousEntry.statement)[1], getLineRange(entry.statement)[0]];
          context.report({
            node: previousEntry.node,
            message: 'There should be no empty line within import group',
            fix: /^\s*$/u.test(sourceCode.text.slice(...removeRange)) ? (fixer) => fixer.removeRange(removeRange) : null,
          });
        }
      });
    };

    return {
      ImportDeclaration(node) {
        if (node.parent.type === 'Program' && node.specifiers.length > 0) {
          entries.push({ node, statement: node, name: node.source.value, rank: getRank(node.source.value) });
        }
      },
      TSImportEqualsDeclaration(node) {
        if (node.parent.type === 'Program' && node.moduleReference.type === 'TSExternalModuleReference' && !node.isExport) {
          entries.push({ node, statement: node, name: node.moduleReference.expression.value, rank: 6 });
        }
      },
      CallExpression(node) {
        const name = getRequireName(node);
        const statement = name !== null ? getRequireStatement(node) : null;
        if (statement) {
          entries.push({ node, statement, name, rank: getRank(name) + 100 });
        }
      },
      'Program:exit': function () {
        if (entries.length === 0) {
          return;
        }
        reportNewlines();
        // NOTE(krishan711): the comparison isn't transitive for mixed ./ and ../ paths, so each group is sorted on its own exactly like eslint-plugin-import to get the same order
        const ranks = [...new Set(entries.map((entry) => entry.rank))].sort((a, b) => a - b);
        const sortedEntries = ranks.flatMap((rank) => entries.filter((entry) => entry.rank === rank).sort((a, b) => compareNames(a.name, b.name)));
        const sortRankByKey = new Map();
        sortedEntries.forEach((entry, index) => {
          sortRankByKey.set(`${entry.name}|${entry.node.importKind}`, Math.floor(entry.rank) + index);
        });
        const sortRanks = new Map(entries.map((entry) => [entry, sortRankByKey.get(`${entry.name}|${entry.node.importKind}`)]));
        const outOfOrderEntries = findOutOfOrder(entries, sortRanks);
        if (outOfOrderEntries.length === 0) {
          return;
        }
        const reversedEntries = [...entries].reverse();
        const reversedSortRanks = new Map(entries.map((entry) => [entry, -sortRanks.get(entry)]));
        const reversedOutOfOrderEntries = findOutOfOrder(reversedEntries, reversedSortRanks);
        if (reversedOutOfOrderEntries.length < outOfOrderEntries.length) {
          reportOutOfOrder(reversedEntries, reversedOutOfOrderEntries, reversedSortRanks, 'after');
        } else {
          reportOutOfOrder(entries, outOfOrderEntries, sortRanks, 'before');
        }
      },
    };
  },
};
