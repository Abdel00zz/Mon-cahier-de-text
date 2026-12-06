import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = fileURLToPath(new URL('../..', import.meta.url));
const relative = file => path.relative(root, file).replaceAll('\\', '/');
const walk = directory => fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
  const full = path.join(directory, entry.name);
  return entry.isDirectory() ? walk(full) : /\.(ts|tsx)$/.test(full) ? [full] : [];
});

const ALLOWED_ROOT_DIRS = new Set([
  '.github', 'api', 'docs', 'public', 'scripts', 'server', 'src', 'tests',
  // Runtime / local ignored directories
  '.aistudio', '.git', '.playwright-cli', '.qwen', '.vercel', 'artifacts', 'dist', 'node_modules', 'tmp',
]);
const ALLOWED_ROOT_FILES = new Set([
  'AGENTS.md', 'README.md', 'LICENSE',
  'package.json', 'package-lock.json', 'bun.lock', 'tsconfig.json', 'vite.config.ts', 'vercel.json', 'components.json',
  'index.html', 'admin.html',
  'firebase.json', '.firebaserc', '.editorconfig', '.env', '.env.local', '.env.example', '.gitattributes', '.gitignore',
  'metadata.json',
]);
const ALLOWED_SRC_ENTRIES = new Set([
  'admin', 'app', 'components', 'domain', 'features', 'hooks', 'i18n', 'infrastructure', 'lib', 'styles', 'types',
  'vite-env.d.ts',
]);

const config = ts.readConfigFile(path.join(root, 'tsconfig.json'), ts.sys.readFile);
if (config.error) throw new Error(ts.flattenDiagnosticMessageText(config.error.messageText, '\n'));
const { options } = ts.parseJsonConfigFileContent(config.config, ts.sys, root);
const cache = ts.createModuleResolutionCache(root, file => file, options);
const files = walk(path.join(root, 'src'));
const dependencies = new Map();
const violations = [];

for (const file of files) {
  const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const imports = [];
  const relFile = relative(file);
  const checkRawControls = relFile.endsWith('.tsx') && !relFile.startsWith('src/components/ui/');
  const FORBIDDEN_JSX_TAGS = new Set(['button', 'select', 'textarea']);
  const isAllowedRawInput = jsxNode => jsxNode.attributes.properties.some(prop =>
    ts.isJsxAttribute(prop) &&
    prop.name.text === 'type' &&
    prop.initializer &&
    ts.isStringLiteral(prop.initializer) &&
    (prop.initializer.text === 'file' || prop.initializer.text === 'hidden')
  );
  const visit = node => {
    let specifier;
    let typeOnly = false;
    if (checkRawControls && (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node))) {
      const tag = node.tagName.getText(source);
      if (FORBIDDEN_JSX_TAGS.has(tag) || tag === 'motion.button' || (tag === 'input' && !isAllowedRawInput(node))) {
        const { line } = source.getLineAndCharacterOfPosition(node.getStart(source));
        violations.push(`${relFile}:${line + 1} utilise <${tag}> brut ; utiliser les primitives shadcn dans src/components/ui/.`);
      }
    }
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      specifier = node.moduleSpecifier;
      typeOnly = node.isTypeOnly || node.importClause?.isTypeOnly || node.importClause?.namedBindings && ts.isNamedImports(node.importClause.namedBindings) && node.importClause.namedBindings.elements.length > 0 && node.importClause.namedBindings.elements.every(element => element.isTypeOnly) && !node.importClause.name;
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      specifier = node.arguments[0];
    }
    if (specifier && ts.isStringLiteralLike(specifier) && !typeOnly) {
      const module = specifier.text;
      // TypeScript returns forward slashes on Windows; the graph uses native paths.
      const resolved = ts.resolveModuleName(module, file, options, ts.sys, cache).resolvedModule?.resolvedFileName;
      const target = resolved ? path.normalize(resolved) : undefined;
      imports.push({ module, target });
      if (target && relative(target).startsWith('api/')) violations.push(`${relFile} importe du code serveur privé (${module}).`);
      if (relFile.startsWith('src/components/ui/') && target && /^src\/(features|admin|app)\//.test(relative(target))) violations.push(`${relFile} dépend d’un écran (${module}).`);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  dependencies.set(file, imports);
}

for (const file of files.filter(file => relative(file).startsWith('src/domain/'))) {
  const seen = new Set();
  const visit = (current, chain) => {
    if (seen.has(current)) return;
    seen.add(current);
    for (const dependency of dependencies.get(current) ?? []) {
      const next = [...chain, dependency.module];
      if (/^(react|react-dom|framer-motion|motion)(\/|$)/.test(dependency.module) || dependency.target && /^src\/(features|components|admin|app)\//.test(relative(dependency.target))) {
        violations.push(`${relative(file)} dépend de l’interface : ${next.join(' → ')}.`);
      } else if (dependency.target && dependencies.has(dependency.target)) visit(dependency.target, next);
    }
  };
  visit(file, []);
}

// Garde-fou de racine : liste blanche stricte pour empêcher le retour des fichiers parasites.
for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
  if (entry.isDirectory()) {
    if (!ALLOWED_ROOT_DIRS.has(entry.name)) violations.push(`Dossier inattendu à la racine : ${entry.name}/.`);
  } else if (!ALLOWED_ROOT_FILES.has(entry.name)) {
    violations.push(`Fichier inattendu à la racine : ${entry.name}.`);
  }
}

// Garde-fou de src/ : 11 dossiers + vite-env.d.ts uniquement.
for (const entry of fs.readdirSync(path.join(root, 'src'), { withFileTypes: true })) {
  if (!ALLOWED_SRC_ENTRIES.has(entry.name)) {
    violations.push(`Entrée inattendue dans src/ : ${entry.name}.`);
  }
}

if (fs.existsSync(path.join(root, 'api', '_admin'))) {
  violations.push('api/_admin/ doit rester fusionné dans api/_lib/admin/.');
}

if (violations.length) {
  console.error([...new Set(violations)].join('\n'));
  process.exitCode = 1;
} else {
  console.log(`Architecture valide : ${files.length} modules ; racine et src/ propres, domaine indépendant de React, UI indépendante des écrans, aucun import client vers api/.`);
}
