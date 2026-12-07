// NOTE(krishan711): eslint's camelcase with { properties: 'never', ignoreDestructuring: false }
const isUnderscored = (name) => {
  const nameBody = name.replace(/^_+|_+$/gu, '');
  return nameBody.includes('_') && nameBody !== nameBody.toUpperCase();
};

const isImportAttributeKey = (node) => {
  const { parent } = node;
  if (parent.type === 'ImportAttribute' && parent.key === node) {
    return true;
  }
  if (parent.type === 'Property' && !parent.computed && parent.key === node && parent.parent.type === 'ObjectExpression') {
    const objectParent = parent.parent.parent;
    if (objectParent.type === 'ImportExpression' && objectParent.options === parent.parent) {
      return true;
    }
    if (objectParent.type === 'Property' && objectParent.parent.type === 'ObjectExpression' && objectParent.parent.parent.type === 'ImportExpression') {
      return isImportAttributeKey(objectParent.key);
    }
  }
  return false;
};

export default {
  meta: {
    type: 'suggestion',
    schema: [],
    messages: {
      notCamelCase: 'Identifier \'{{name}}\' is not in camel case.',
    },
  },
  create(context) {
    const { sourceCode } = context;
    const reportedPositions = new Set();

    const report = (node) => {
      if (reportedPositions.has(node.range[0])) {
        return;
      }
      reportedPositions.add(node.range[0]);
      context.report({ node, messageId: 'notCamelCase', data: { name: node.name } });
    };

    const reportReference = (node) => {
      if (node.parent.type === 'CallExpression' || node.parent.type === 'NewExpression') {
        return;
      }
      if (node.parent.type === 'AssignmentPattern' && node.parent.right === node) {
        return;
      }
      if (isImportAttributeKey(node)) {
        return;
      }
      report(node);
    };

    const checkDeclaredVariables = (node, shouldSkipInitReferences) => {
      sourceCode.getDeclaredVariables(node).forEach((variable) => {
        if (!isUnderscored(variable.name)) {
          return;
        }
        report(variable.identifiers[0]);
        variable.references.forEach((reference) => {
          if (shouldSkipInitReferences && reference.init) {
            return;
          }
          reportReference(reference.identifier);
        });
      });
    };

    const checkName = (node) => {
      if (isUnderscored(node.name)) {
        report(node);
      }
    };

    return {
      Program(node) {
        const scope = sourceCode.getScope(node);
        scope.variables.forEach((variable) => {
          if (variable.identifiers.length > 0 || !isUnderscored(variable.name)) {
            return;
          }
          variable.references.forEach((reference) => reportReference(reference.identifier));
        });
        scope.through.forEach((reference) => {
          const { identifier } = reference;
          if (!isUnderscored(identifier.name) || isImportAttributeKey(identifier)) {
            return;
          }
          reportReference(identifier);
        });
      },
      'VariableDeclaration, FunctionDeclaration, FunctionExpression, ArrowFunctionExpression, ClassDeclaration, ClassExpression, CatchClause': function (node) {
        checkDeclaredVariables(node, true);
      },
      ImportDeclaration(node) {
        checkDeclaredVariables(node, false);
      },
      'ExportAllDeclaration > Identifier.exported, ExportSpecifier > Identifier.exported': checkName,
      'LabeledStatement > Identifier.label, BreakStatement > Identifier.label, ContinueStatement > Identifier.label': checkName,
    };
  },
};
