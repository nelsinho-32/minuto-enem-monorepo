const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

// Caminho do projeto (apps/web) e caminho raiz do monorepo
const projectRoot = __dirname;
const monorepoRoot = path.resolve(projectRoot, '../..');

const config = getDefaultConfig(projectRoot);

// 1. Monitora apenas o pacote compartilhado e as dependências fora do app.
config.watchFolders = [
  path.resolve(monorepoRoot, 'packages/shared'),
  path.resolve(monorepoRoot, 'node_modules'),
];

// 2. Garante que o Metro resolva dependências em apps/web e na raiz do monorepo
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(monorepoRoot, 'node_modules'),
];

// Expo SQLite usa um arquivo .wasm no Web. Sem a extensao em assetExts,
// o Metro nao consegue empacotar wa-sqlite/wa-sqlite.wasm.
if (!config.resolver.assetExts.includes('wasm')) {
  config.resolver.assetExts.push('wasm');
}

module.exports = config;

