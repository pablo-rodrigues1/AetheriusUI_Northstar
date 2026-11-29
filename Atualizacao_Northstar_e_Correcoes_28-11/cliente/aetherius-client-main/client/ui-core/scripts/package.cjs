#!/usr/bin/env node
// Monta o mod da UI Core para o CEF do Skyrim Platform.
// node ui-core/scripts/package.cjs --bridge <dll> --cef-renderer <exe.hidden> [--client-js <js>] [--calendar <dll>]
//      [--out <ui-core-mod>] [--sign-certificate <thumbprint> | --allow-unsigned-development]
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { execFileSync } = require('child_process');

const args = process.argv.slice(2);
const arg = (name, fallback) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : fallback; };
const uiCore = path.resolve(__dirname, '..');
const client = path.resolve(uiCore, '..');
const bridge = arg('--bridge');
const engineRenderer = arg('--cef-renderer');
const clientJs = path.resolve(arg('--client-js', path.join(client, '..', 'build', 'dist', 'client', 'Data', 'Platform', 'Plugins', 'skymp5-client.js')));
const out = path.resolve(arg('--out', path.join(client, '..', 'build', 'dist', 'ui-core-mod')));
const symbols = path.join(path.dirname(out), 'ui-core-symbols');
const developmentUnsigned = args.includes('--allow-unsigned-development');
const signCertificate = arg('--sign-certificate');
if (developmentUnsigned && signCertificate) throw new Error('Escolha assinatura ou pacote local sem assinatura');
if (!developmentUnsigned && process.platform !== 'win32') throw new Error('Pacote de release exige verificação Authenticode no Windows');

if (!bridge || !fs.existsSync(bridge)) throw new Error('--bridge: AetheriusUIBridge.dll não encontrado');
if (!engineRenderer || !fs.statSync(engineRenderer, { throwIfNoEntry: false })?.isFile()) {
  throw new Error('--cef-renderer: SkyrimPlatformCEF.exe.hidden não encontrado');
}
if (!fs.existsSync(clientJs)) throw new Error('--client-js: bundle do cliente não encontrado (rode npm run build)');

// Recria só a pasta do mod: arquivo removido do pacote não pode sobreviver.
if (path.basename(out) !== 'ui-core-mod' && !args.includes('--force-out')) throw new Error('Por segurança, --out precisa terminar em ui-core-mod (ou use --force-out)');
fs.rmSync(out, { recursive: true, force: true });
const copy = (from, to) => { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.cpSync(from, to, { recursive: true }); };

copy(bridge, path.join(out, 'SKSE', 'Plugins', 'AetheriusUIBridge.dll'));
copy(path.join(uiCore, 'native', 'AetheriusUIBridge.ini'), path.join(out, 'SKSE', 'Plugins', 'AetheriusUIBridge.ini'));
const pdb = bridge.replace(/\.dll$/i, '.pdb');
if (fs.existsSync(pdb)) copy(pdb, path.join(symbols, 'AetheriusUIBridge.pdb'));

const platformUi = path.join(out, 'Platform', 'UI');
for (const file of ['index.html', 'bootstrap.js', 'aetherius-host.js', 'page-theme.css'])
  copy(path.join(client, file), path.join(platformUi, file));
copy(path.join(client, 'meridian', 'widgets.js'), path.join(platformUi, 'widgets.js'));
for (const dir of ['admin-panel', 'residences', 'fonts', 'loaders'])
  copy(path.join(client, dir), path.join(platformUi, dir));
copy(path.join(uiCore, 'modules', 'supernatural'), path.join(platformUi, 'ui-core', 'modules', 'supernatural'));
copy(path.join(client, 'meridian', 'SkyrimPlatform.ini'), path.join(out, 'SKSE', 'Plugins', 'SkyrimPlatform.ini'));
copy(path.join(uiCore, 'tweenoptions'), path.join(out, 'Interface', 'tweenoptions'));

const frontend = path.join(platformUi, 'aetheriusui');
copy(path.join(uiCore, 'frontend'), frontend);
for (const id of fs.readdirSync(path.join(uiCore, 'modules'))) copy(path.join(uiCore, 'modules', id), path.join(frontend, 'modules', id));

// modules-config.js: só módulos cujos arquivos existem dentro da própria pasta.
const modules = JSON.parse(fs.readFileSync(path.join(uiCore, 'modules.json'), 'utf8'));
for (const entry of modules.modules) for (const asset of [...entry.styles, ...entry.scripts]) {
  if (!asset.startsWith('modules/' + entry.id + '/') || asset.includes('..') || !fs.existsSync(path.join(frontend, asset)))
    throw new Error('Arquivo de módulo inválido ou ausente: ' + asset);
}
fs.writeFileSync(path.join(frontend, 'modules-config.js'), 'window.AetheriusUIInstalledModules=Object.freeze(' + JSON.stringify(modules) + ');\n');

copy(clientJs, path.join(out, 'Platform', 'Plugins', 'skymp5-client.js'));
copy(engineRenderer, path.join(out, 'Platform', 'Distribution', 'RuntimeDependencies', 'SkyrimPlatformCEF.exe.hidden'));
// Calendário nativo do AetheriusWeatherSystem (calendar-native/, build-calendar.sh): opcional.
const calendar = arg('--calendar');
if (calendar) {
  if (!fs.existsSync(calendar)) throw new Error('--calendar: AetheriusCalendar.dll não encontrado');
  copy(calendar, path.join(out, 'SKSE', 'Plugins', 'AetheriusCalendar.dll'));
}

// Assinar os arquivos COPIADOS, antes dos hashes. Não modificar dependências ou
// builds compartilhados. Sem certificado, aceita somente binários já assinados.
if (!developmentUnsigned) {
  const signingArgs = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'sign-release.ps1'), '-Root', out];
  if (signCertificate) signingArgs.push('-CertificateThumbprint', signCertificate);
  // PowerShell 7 may pass its module path to Node. Windows PowerShell must
  // resolve its own Security module, which implements Authenticode checks.
  const signingEnv = { ...process.env };
  for (const key of Object.keys(signingEnv)) if (key.toLowerCase() === 'psmodulepath') delete signingEnv[key];
  execFileSync('powershell.exe', signingArgs, { stdio: 'inherit', env: signingEnv });
} else {
  console.warn('DESENVOLVIMENTO LOCAL: pacote sem verificação de assinatura; não publicar.');
}

const files = [];
(function walk(dir) {
  for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, item.name);
    if (item.isDirectory()) walk(file);
    else files.push({ path: path.relative(out, file).replaceAll('\\', '/'), size: fs.statSync(file).size, sha256: crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex') });
  }
})(out);
fs.writeFileSync(path.join(out, 'ui-core-manifest.json'), JSON.stringify({ schemaVersion: 1, generated: new Date().toISOString(), runtime: '1.6.1170.0', gameplayMutations: false, distribution: developmentUnsigned ? 'unsigned-development' : 'authenticode-verified', files }, null, 2) + '\n');
console.log(JSON.stringify({ out, files: files.length }));
