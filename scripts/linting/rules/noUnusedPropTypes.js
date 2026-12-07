const ALL_PROPS = Symbol('allProps');
const COMPONENT_WRAPPERS = new Set(['memo', 'forwardRef']);
const COMPONENT_SUPER_CLASSES = new Set(['Component', 'PureComponent']);
const COMPONENT_TYPES = new Set(['FC', 'FunctionComponent', 'VFC']);
const FUNCTION_TYPES = new Set(['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression']);
const LIFECYCLE_PROPS_METHODS = new Set(['componentDidUpdate', 'shouldComponentUpdate', 'componentWillReceiveProps', 'getSnapshotBeforeUpdate', 'getDerivedStateFromProps', 'UNSAFE_componentWillReceiveProps', 'UNSAFE_componentWillUpdate', 'componentWillUpdate']);

const getName = (node) => {
  if (node.type === 'Identifier') {
    return node.name;
  }
  if (node.type === 'MemberExpression' && !node.computed) {
    return node.property.name;
  }
  if (node.type === 'TSQualifiedName') {
    return node.right.name;
  }
  return null;
};

const getKeyName = (key, computed) => {
  if (!computed && key.type === 'Identifier') {
    return key.name;
  }
  if (key.type === 'Literal' && typeof key.value === 'string') {
    return key.value;
  }
  return null;
};

const containsJsx = (node) => {
  if (!node) {
    return false;
  }
  if (node.type === 'JSXElement' || node.type === 'JSXFragment') {
    return true;
  }
  if (node.type === 'ConditionalExpression') {
    return containsJsx(node.consequent) || containsJsx(node.alternate);
  }
  if (node.type === 'LogicalExpression') {
    return containsJsx(node.left) || containsJsx(node.right);
  }
  if (['TSAsExpression', 'TSSatisfiesExpression', 'TSNonNullExpression', 'ParenthesizedExpression'].includes(node.type)) {
    return containsJsx(node.expression);
  }
  return false;
};

const getFunctionName = (node) => {
  if (node.id) {
    return node.id.name;
  }
  if (node.parent.type === 'VariableDeclarator' && node.parent.id.type === 'Identifier') {
    return node.parent.id.name;
  }
  return null;
};

const isWrappedComponent = (node) => node.parent.type === 'CallExpression' && node.parent.arguments[0] === node && COMPONENT_WRAPPERS.has(getName(node.parent.callee));

const getComponentTypeFromVariable = (node) => {
  const declarator = isWrappedComponent(node) ? node.parent.parent : node.parent;
  if (declarator?.type !== 'VariableDeclarator') {
    return null;
  }
  const typeAnnotation = declarator.id.typeAnnotation?.typeAnnotation;
  if (typeAnnotation?.type === 'TSTypeReference' && COMPONENT_TYPES.has(getName(typeAnnotation.typeName))) {
    return (typeAnnotation.typeArguments || typeAnnotation.typeParameters)?.params[0] || null;
  }
  return null;
};

const getEnclosingFunction = (node) => {
  let current = node.parent;
  while (current && !FUNCTION_TYPES.has(current.type)) {
    current = current.parent;
  }
  return current;
};

const getEnclosingClass = (node) => {
  let current = node.parent;
  while (current && current.type !== 'ClassBody') {
    current = current.parent;
  }
  return current ? current.parent : null;
};

const addUsedNamesFromPattern = (pattern, usedNames) => {
  pattern.properties.forEach((property) => {
    const name = property.type === 'RestElement' ? null : getKeyName(property.key, property.computed);
    usedNames.add(name === null ? ALL_PROPS : name);
  });
};

const addUsedNamesFromReference = (reference, usedNames) => {
  let node = reference;
  while (node.parent.type === 'TSNonNullExpression' || node.parent.type === 'TSAsExpression') {
    node = node.parent;
  }
  const { parent } = node;
  if (parent.type === 'MemberExpression' && parent.object === node) {
    const name = getKeyName(parent.property, parent.computed);
    usedNames.add(name === null ? ALL_PROPS : name);
  } else if (parent.type === 'VariableDeclarator' && parent.init === node && parent.id.type === 'ObjectPattern') {
    addUsedNamesFromPattern(parent.id, usedNames);
  } else if (parent.type === 'AssignmentExpression' && parent.right === node && parent.left.type === 'ObjectPattern') {
    addUsedNamesFromPattern(parent.left, usedNames);
  }
};

const getPropsParameterType = (parameter) => {
  const node = parameter?.type === 'AssignmentPattern' ? parameter.left : parameter;
  if (!node?.typeAnnotation || !(node.type === 'ObjectPattern' || (node.type === 'Identifier' && node.name === 'props'))) {
    return null;
  }
  return node.typeAnnotation.typeAnnotation;
};

const getForwardRefPropsType = (node) => {
  if (node.parent.type !== 'CallExpression' || getName(node.parent.callee) !== 'forwardRef') {
    return null;
  }
  return (node.parent.typeArguments || node.parent.typeParameters)?.params[1] || null;
};

export default {
  meta: {
    type: 'suggestion',
    schema: [],
    messages: {
      unusedPropType: '\'{{name}}\' PropType is defined but prop is never used',
    },
  },
  create(context) {
    const { sourceCode } = context;
    const typeDeclarations = new Map();
    const functionsReturningJsx = new Set();
    const thisPropsByClass = new Map();
    const lastSpreadByFunction = new Map();
    const components = [];

    const collectMembers = (typeNode, members, seenNames) => {
      if (!typeNode) {
        return;
      }
      if (typeNode.type === 'TSTypeLiteral') {
        members.push(...typeNode.members);
      } else if (typeNode.type === 'TSIntersectionType') {
        typeNode.types.forEach((type) => collectMembers(type, members, seenNames));
      } else if (typeNode.type === 'TSTypeReference' && typeNode.typeName.type === 'Identifier' && !seenNames.has(typeNode.typeName.name)) {
        seenNames.add(typeNode.typeName.name);
        const declaration = typeDeclarations.get(typeNode.typeName.name);
        if (declaration?.type === 'TSInterfaceDeclaration') {
          members.push(...declaration.body.body);
          (declaration.extends || []).forEach((heritage) => collectMembers({ type: 'TSTypeReference', typeName: heritage.expression }, members, seenNames));
        } else if (declaration?.type === 'TSTypeAliasDeclaration') {
          collectMembers(declaration.typeAnnotation, members, seenNames);
        }
      }
    };

    const addUsedNamesFromParameter = (functionNode, parameter, usedNames) => {
      if (parameter.type === 'ObjectPattern') {
        addUsedNamesFromPattern(parameter, usedNames);
      } else if (parameter.type === 'Identifier') {
        const variable = sourceCode.getDeclaredVariables(functionNode).find((declaredVariable) => declaredVariable.identifiers.includes(parameter));
        (variable?.references || []).forEach((reference) => addUsedNamesFromReference(reference.identifier, usedNames));
      } else if (parameter.type === 'AssignmentPattern') {
        addUsedNamesFromParameter(functionNode, parameter.left, usedNames);
      } else {
        usedNames.add(ALL_PROPS);
      }
    };

    const checkFunction = (node) => {
      const parameter = node.params[0];
      const typeNode = getForwardRefPropsType(node) || getPropsParameterType(parameter) || getComponentTypeFromVariable(node);
      if (!typeNode || lastSpreadByFunction.get(node)?.type === 'JSXSpreadAttribute') {
        return;
      }
      const name = getFunctionName(node);
      if (isWrappedComponent(node) || (name && /^[A-Z]/u.test(name) && functionsReturningJsx.has(node))) {
        components.push({ typeNode, addUsedNames: (usedNames) => addUsedNamesFromParameter(node, parameter, usedNames) });
      }
    };

    const checkClass = (node) => {
      if (!node.superClass || !COMPONENT_SUPER_CLASSES.has(getName(node.superClass))) {
        return;
      }
      const typeNode = (node.superTypeArguments || node.superTypeParameters)?.params[0];
      if (!typeNode || lastSpreadByFunction.get(node)?.type === 'JSXSpreadAttribute') {
        return;
      }
      components.push({
        typeNode,
        addUsedNames: (usedNames) => {
          (thisPropsByClass.get(node) || []).forEach((memberExpression) => addUsedNamesFromReference(memberExpression, usedNames));
          node.body.body.forEach((member) => {
            if (member.type === 'MethodDefinition' && LIFECYCLE_PROPS_METHODS.has(getKeyName(member.key, member.computed)) && member.value.params[0]) {
              addUsedNamesFromParameter(member.value, member.value.params[0], usedNames);
            }
          });
        },
      });
    };

    return {
      'MemberExpression[object.type="ThisExpression"]': function (node) {
        const classNode = getEnclosingClass(node);
        if (classNode && getKeyName(node.property, node.computed) === 'props') {
          thisPropsByClass.set(classNode, [...(thisPropsByClass.get(classNode) || []), node]);
        }
      },
      JSXSpreadAttribute(node) {
        let current = getEnclosingFunction(node);
        while (current) {
          lastSpreadByFunction.set(current, node.argument.type === 'ObjectExpression' ? { type: 'ObjectExpression' } : node);
          current = getEnclosingFunction(current);
        }
        const classNode = getEnclosingClass(node);
        if (classNode) {
          lastSpreadByFunction.set(classNode, node.argument.type === 'ObjectExpression' ? { type: 'ObjectExpression' } : node);
        }
      },
      'TSInterfaceDeclaration, TSTypeAliasDeclaration': function (node) {
        if (['Program', 'ExportNamedDeclaration', 'ExportDefaultDeclaration'].includes(node.parent.type)) {
          typeDeclarations.set(node.id.name, node);
        }
      },
      ReturnStatement(node) {
        if (containsJsx(node.argument)) {
          functionsReturningJsx.add(getEnclosingFunction(node));
        }
      },
      'ArrowFunctionExpression[expression=true]': function (node) {
        if (containsJsx(node.body)) {
          functionsReturningJsx.add(node);
        }
      },
      'FunctionDeclaration:exit': checkFunction,
      'FunctionExpression:exit': checkFunction,
      'ArrowFunctionExpression:exit': checkFunction,
      'ClassDeclaration:exit': checkClass,
      'ClassExpression:exit': checkClass,
      'Program:exit': function () {
        const usedMembers = new Set();
        const allMembers = new Set();
        components.forEach((component) => {
          const members = [];
          collectMembers(component.typeNode, members, new Set());
          const usedNames = new Set();
          component.addUsedNames(usedNames);
          members.forEach((member) => {
            allMembers.add(member);
            const name = member.key ? getKeyName(member.key, member.computed) : null;
            if (usedNames.has(ALL_PROPS) || name === null || usedNames.has(name)) {
              usedMembers.add(member);
            }
          });
        });
        allMembers.forEach((member) => {
          if (!usedMembers.has(member) && (member.type === 'TSPropertySignature' || member.type === 'TSMethodSignature')) {
            context.report({ node: member.key, messageId: 'unusedPropType', data: { name: getKeyName(member.key, member.computed) } });
          }
        });
      },
    };
  },
};
