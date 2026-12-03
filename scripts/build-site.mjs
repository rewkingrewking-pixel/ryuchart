import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile, copyFile } from 'node:fs/promises';

const output = new URL('../dist/server/', import.meta.url);
const source = new URL('../dist/', import.meta.url);
const types = { html: 'text/html', js: 'text/javascript', css: 'text/css' };
const files = await readdir(source, { withFileTypes: true });
const assets = {};
for (const file of files) {
  if (!file.isFile()) continue;
  const type = types[file.name.split('.').at(-1)];
  if (!type) continue;
  const content = await readFile(new URL(file.name, source), 'utf8');
  const etag = '"' + createHash('sha256').update(content).digest('base64url') + '"';
  assets['/' + file.name] = [type + '; charset=utf-8', content, etag];
}

// Keep the vendor library separately cacheable when application code changes.
const hashTag = content => '"' + createHash('sha256').update(content).digest('base64url') + '"';
const [htmlType, html] = assets['/index.html'];
const scriptTags = [...html.matchAll(/<script src="([^"?]+)(?:\?[^"]*)?"><\/script>/g)];
const chunks = [scriptTags.slice(0, 1), scriptTags.slice(1)];
function bundle(name, extension, content) {
  const etag = hashTag(content);
  const path = '/bundles/' + name + '-' + etag.slice(1,-1) + '.' + extension;
  assets[path] = [types[extension] + '; charset=utf-8', content, etag];
  return path;
}
const tags = chunks.map((group, index) => {
  const code = group.map(([,name]) => assets['/' + name][1]).join('\n;\n');
  const path = bundle(index ? 'planner' : 'charts', 'js', code);
  return '<script defer src="' + path + '"></script>';
});
const styles = [...html.matchAll(/<link rel="stylesheet" href="([^"?]+)(?:\?[^"]*)?">/g)];
const css = styles.map(([,name]) => assets['/' + name][1]).join('\n');
const stylesheet = bundle('planner', 'css', css);
const builtHtml = (html.slice(0, scriptTags[0].index) +
  html.slice(scriptTags.at(-1).index + scriptTags.at(-1)[0].length))
  .replace(/<link rel="stylesheet" href="[^"]+">/g, (tag, offset) =>
    offset === styles[0].index ? '<link rel="stylesheet" href="' + stylesheet + '">' : '')
  .replace('</head>', tags.join('\n') + '\n</head>');
assets['/index.html'] = [htmlType, builtHtml, hashTag(builtHtml)];

await mkdir(output, { recursive: true });
await Promise.all([
  writeFile(new URL('assets.mjs', output), 'export const assets = ' + JSON.stringify(assets) + ';\n'),
  copyFile(new URL('../worker/index.mjs', import.meta.url), new URL('index.js', output)),
  copyFile(new URL('../worker/ctrader.mjs', import.meta.url), new URL('ctrader.mjs', output))
]);
