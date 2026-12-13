import { readCatalog } from './catalog.mjs';

try {
  const {manifest,edition} = await readCatalog(process.argv[2] ?? 'dados');
  for(const f of manifest) console.log(f.file.padEnd(22),f.rows);
  console.log('Acervo válido · SHA-256',edition);
} catch (e) {
  console.error(e.message);
  process.exitCode=1;
}
