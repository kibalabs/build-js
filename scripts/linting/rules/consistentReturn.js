const getFunctionDescription = (node) => {
  if (node.type === 'Program') {
    return 'program';
  }
  const { parent } = node;
  const isMethod = parent.type === 'MethodDefinition' || (parent.type === 'Property' && parent.method);
  const kind = isMethod ? 'method' : `${node.async ? 'async ' : ''}${node.type === 'ArrowFunctionExpression' ? 'arrow function' : 'function'}`;
  let name = node.id?.name;
  if (!name && isMethod && parent.key.type === 'Identifier') {
    name = parent.key.name;
  } else if (!name && parent.type === 'VariableDeclarator' && parent.id.type === 'Identifier') {
    name = parent.id.name;
  } else if (!name && parent.type === 'Property' && parent.key.type === 'Identifier') {
    name = parent.key.name;
  }
  return name ? `${kind} '${name}'` : kind;
};

const upperCaseFirst = (text) => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;

const isConstructor = (node) => {
  if (node.type === 'FunctionExpression' && node.parent.type === 'MethodDefinition' && node.parent.kind === 'constructor') {
    return true;
  }
  return (node.type === 'FunctionDeclaration' || node.type === 'FunctionExpression') && Boolean(node.id) && /^[A-Z]/u.test(node.id.name);
};

export default {
  meta: {
    type: 'suggestion',
    schema: [],
    messages: {
      missingReturn: 'Expected to return a value at the end of {{name}}.',
      missingReturnValue: '{{name}} expected a return value.',
      unexpectedReturnValue: '{{name}} expected no return value.',
    },
  },
  create(context) {
    const { sourceCode } = context;
    let functionInfo = null;

    const checkLastSegment = (node) => {
      const hasReachableSegment = [...functionInfo.currentSegments].some((segment) => segment.reachable);
      if (!functionInfo.hasReturnValue || !hasReachableSegment || isConstructor(node)) {
        return;
      }
      let loc;
      if (node.type === 'Program') {
        loc = { line: 1, column: 0 };
      } else if (node.type === 'ArrowFunctionExpression') {
        loc = sourceCode.getTokenBefore(node.body, (token) => token.value === '=>' && token.type === 'Punctuator').loc;
      } else if (node.parent.type === 'MethodDefinition' || (node.parent.type === 'Property' && node.parent.method)) {
        loc = node.parent.key.loc;
      } else {
        loc = (node.id || sourceCode.getFirstToken(node)).loc;
      }
      context.report({ node, loc, messageId: 'missingReturn', data: { name: getFunctionDescription(node) } });
    };

    return {
      onCodePathStart(codePath, node) {
        functionInfo = { upper: functionInfo, node, hasReturn: false, hasReturnValue: false, messageId: '', name: '', currentSegments: new Set() };
      },
      onCodePathEnd() {
        functionInfo = functionInfo.upper;
      },
      onCodePathSegmentStart(segment) {
        functionInfo.currentSegments.add(segment);
      },
      onCodePathSegmentEnd(segment) {
        functionInfo.currentSegments.delete(segment);
      },
      onUnreachableCodePathSegmentStart(segment) {
        functionInfo.currentSegments.add(segment);
      },
      onUnreachableCodePathSegmentEnd(segment) {
        functionInfo.currentSegments.delete(segment);
      },
      ReturnStatement(node) {
        const hasReturnValue = Boolean(node.argument);
        if (!functionInfo.hasReturn) {
          functionInfo.hasReturn = true;
          functionInfo.hasReturnValue = hasReturnValue;
          functionInfo.messageId = hasReturnValue ? 'missingReturnValue' : 'unexpectedReturnValue';
          functionInfo.name = functionInfo.node.type === 'Program' ? 'Program' : upperCaseFirst(getFunctionDescription(functionInfo.node));
        } else if (functionInfo.hasReturnValue !== hasReturnValue) {
          context.report({ node, messageId: functionInfo.messageId, data: { name: functionInfo.name } });
        }
      },
      'Program:exit': checkLastSegment,
      'FunctionDeclaration:exit': checkLastSegment,
      'FunctionExpression:exit': checkLastSegment,
      'ArrowFunctionExpression:exit': checkLastSegment,
    };
  },
};
