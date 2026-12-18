import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const packageRoot = fileURLToPath(new URL('../', import.meta.url));
const tempRoot = await mkdtemp(join(tmpdir(), 'vitrine-packed-consumer-'));
const consumerRoot = join(tempRoot, 'consumer');
const consumerDist = join(consumerRoot, 'dist');
const args = process.argv.slice(2).filter((argument) => argument !== '--');
assert(args.length <= 1, 'Provide at most one package specifier');
const packageSpec = args[0];
let server;
let browser;

function run(command, args, cwd) {
  const result = spawnSync(command, args, { cwd, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(' ')} failed with status ${result.status}`);
  }
}

try {
  const repositoryRoot = resolve(packageRoot, '../..');
  const repositoryLicense = await readFile(join(repositoryRoot, 'LICENSE.md'), 'utf8');
  const packageLicense = await readFile(join(packageRoot, 'LICENSE.md'), 'utf8');
  assert.equal(packageLicense, repositoryLicense, 'Packaged license must match the repository license');

  await mkdir(join(consumerRoot, 'src'), { recursive: true });

  let dependency;
  if (packageSpec) {
    dependency = packageSpec;
  } else {
    run('pnpm', ['pack', '--pack-destination', tempRoot], packageRoot);
    const tarballs = (await readdir(tempRoot))
      .filter((name) => name.endsWith('.tgz'));
    assert.equal(tarballs.length, 1, 'Expected exactly one packed core tarball');
    dependency = `file:../${tarballs[0]}`;
  }

  await writeFile(join(consumerRoot, 'package.json'), JSON.stringify({
    name: 'vitrine-packed-consumer',
    private: true,
    type: 'module',
    scripts: { build: 'vite build --base=./' },
    dependencies: { '@frouaix/vitrine': dependency },
    devDependencies: { typescript: '5.9.3', vite: '7.3.1' }
  }, null, 2));
  await writeFile(join(consumerRoot, 'tsconfig.json'), JSON.stringify({
    compilerOptions: {
      target: 'ES2022',
      module: 'ESNext',
      moduleResolution: 'Bundler',
      strict: true,
      skipLibCheck: false,
      lib: ['ES2022', 'DOM'],
      noEmit: true
    },
    include: ['src']
  }, null, 2));
  await writeFile(join(consumerRoot, 'index.html'), `<!doctype html>
<html lang="en">
  <head><meta charset="UTF-8"><title>Packed Vitrine check</title></head>
  <body>
    <canvas id="canvas"></canvas>
    <script type="module" src="/src/main.ts"></script>
  </body>
</html>
`);
  await writeFile(join(consumerRoot, 'src/main.ts'), `import {
  ImmediateRenderer,
  group,
  rectangle,
  text
} from '@frouaix/vitrine';

const canvas = document.querySelector<HTMLCanvasElement>('#canvas');
if (!canvas) throw new Error('Canvas element not found');

const renderer = new ImmediateRenderer({
  canvas,
  dx: 180,
  dy: 120,
  pixelRatio: 1,
  fEnableEvents: false
});
renderer.render(group({}, [
  rectangle({ x: 8, y: 8, dx: 60, dy: 45, fill: '#ff0000' }),
  text({ x: 8, y: 90, text: 'packed offline', fontSize: 16, fill: '#000000' })
]));
`);

  run('pnpm', ['install', '--no-frozen-lockfile'], consumerRoot);
  run('pnpm', ['exec', 'tsc', '--noEmit'], consumerRoot);
  run('pnpm', ['run', 'build'], consumerRoot);

  server = createServer(async (request, response) => {
    const requestPath = decodeURIComponent(new URL(request.url ?? '/', 'http://127.0.0.1').pathname);
    const filePath = resolve(consumerDist, requestPath === '/' ? './index.html' : `.${requestPath}`);
    if (filePath !== consumerDist && !filePath.startsWith(`${consumerDist}${sep}`)) {
      response.writeHead(403).end();
      return;
    }

    let content;
    try {
      content = await readFile(filePath);
    } catch (error) {
      if (error.code === 'ENOENT') {
        response.writeHead(404).end();
        return;
      }
      console.error(error);
      response.writeHead(500).end();
      return;
    }

    const contentType = {
      '.html': 'text/html; charset=utf-8',
      '.js': 'text/javascript; charset=utf-8',
      '.css': 'text/css; charset=utf-8'
    }[extname(filePath)] ?? 'application/octet-stream';
    response.setHeader('content-type', contentType);
    response.end(content);
  });
  await new Promise((resolveListen, rejectListen) => {
    server.once('error', rejectListen);
    server.listen(0, '127.0.0.1', resolveListen);
  });

  const address = server.address();
  assert(address && typeof address !== 'string', 'Expected a TCP test server');
  const origin = `http://127.0.0.1:${address.port}`;
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  const externalRequests = [];
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.route('**/*', async (route) => {
    if (new URL(route.request().url()).origin !== origin) {
      externalRequests.push(route.request().url());
      await route.abort();
      return;
    }
    await route.continue();
  });
  await page.goto(origin, { waitUntil: 'load' });

  const rendered = await page.evaluate(() => {
    const canvas = document.querySelector('canvas');
    if (!canvas) throw new Error('Canvas element not found');
    return {
      pixel: [...canvas.getContext('2d').getImageData(20, 20, 1, 1).data],
      dimensions: [canvas.width, canvas.height]
    };
  });
  assert.deepEqual(rendered.dimensions, [180, 120]);
  assert.deepEqual(rendered.pixel, [255, 0, 0, 255]);
  assert.deepEqual(externalRequests, [], 'The page made a non-local network request');
  assert.deepEqual(pageErrors, [], 'The page raised a browser error');
  console.log(`Packed consumer rendered successfully (${packageSpec ?? 'local tarball'}).`);
} finally {
  try {
    await browser?.close();
  } finally {
    try {
      if (server?.listening) {
        await new Promise((resolveClose, rejectClose) => {
          server.close((error) => error ? rejectClose(error) : resolveClose());
        });
      }
    } finally {
      await rm(tempRoot, { recursive: true, force: true });
    }
  }
}
