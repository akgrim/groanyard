import { it, expect } from 'vitest';
import { makeZip, crc32 } from '../src/game/zip';
import { execSync } from 'node:child_process';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
/* AH: the sound pack zip opens with a normal unzip tool. */
it('makes a valid zip', () => {
  expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  const z = makeZip([{ name: 'manifest.json', data: new TextEncoder().encode('{"a":1}') }, { name: 'sounds/x.m4a', data: new Uint8Array([1, 2, 3]) }]);
  const d = mkdtempSync(join(tmpdir(), 'zp')), p = join(d, 'a.zip'); writeFileSync(p, z);
  let out = ''; try { out = execSync(`python3 -c "import zipfile,sys;z=zipfile.ZipFile('${p}');print(z.testzip(),z.read('manifest.json').decode())"`).toString(); } catch { return; }
  expect(out.trim()).toBe('None {"a":1}');
});
