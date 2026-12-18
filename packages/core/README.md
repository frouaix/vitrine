# @frouaix/vitrine

Vitrine is an immediate-mode graphics library for browser canvas applications.
The core package has no runtime dependencies.

```sh
npm install @frouaix/vitrine
```

Use an ESM-aware bundler such as Vite. The package targets browsers with the
DOM and Canvas 2D APIs; it is not a CommonJS package or a direct browser
`<script>` distribution. The packaging workflow is verified with Node.js 24
and pnpm 10.28.2; Node.js is tooling only, not a supported rendering runtime.

```ts
import { ImmediateRenderer, group, rectangle, text } from '@frouaix/vitrine';

const canvas = document.querySelector<HTMLCanvasElement>('#canvas');
if (!canvas) throw new Error('Canvas element not found');

const renderer = new ImmediateRenderer({ canvas, dx: 320, dy: 180 });
renderer.render(group({}, [
  rectangle({ x: 8, y: 8, dx: 100, dy: 50, fill: '#f00' }),
  text({ x: 8, y: 90, text: 'Hello, Vitrine', fontSize: 16, fill: '#000' })
]));
```
