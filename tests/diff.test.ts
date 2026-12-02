import { describe, expect, it } from 'vitest';
import { countHunks, parseNameStatus } from '../src/diff.js';

describe('parseNameStatus', () => {
  it('parses added/modified/deleted rows', () => {
    const files = parseNameStatus('A\tsrc/new.ts\nM\tsrc/old.ts\nD\tsrc/gone.ts\n');
    expect(files).toEqual([
      expect.objectContaining({ path: 'src/new.ts', status: 'A' }),
      expect.objectContaining({ path: 'src/old.ts', status: 'M' }),
      expect.objectContaining({ path: 'src/gone.ts', status: 'D' }),
    ]);
  });

  it('parses renames and keeps the destination path', () => {
    const files = parseNameStatus('R100\told.ts\tnew.ts\n');
    expect(files).toHaveLength(1);
    expect(files[0]).toMatchObject({ path: 'new.ts', status: 'R' });
  });
});

describe('countHunks', () => {
  it('counts additions and deletions per file', () => {
    const diff = [
      'diff --git a/a.ts b/a.ts',
      '--- a/a.ts',
      '+++ b/a.ts',
      '@@ -1,2 +1,3 @@',
      ' keep',
      '-old',
      '+new',
      '+extra',
    ].join('\n');
    const counts = countHunks(diff);
    expect(counts['a.ts']).toEqual({ additions: 2, deletions: 1 });
  });
});
