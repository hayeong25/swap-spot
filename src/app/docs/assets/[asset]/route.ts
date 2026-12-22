import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

const assets = new Map([
  ['swagger-ui-bundle.js', 'text/javascript; charset=utf-8'],
]);

export async function GET(_request: Request, { params }: { params: Promise<{ asset: string }> }) {
  const { asset } = await params;
  const contentType = assets.get(asset);
  if (!contentType) return new Response(null, { status: 404 });
  const source = await readFile(join(process.cwd(), 'node_modules', 'swagger-ui-dist', asset));
  return new Response(new Uint8Array(source), {
    headers: { 'Content-Type': contentType, 'Cache-Control': 'public, max-age=3600' },
  });
}
