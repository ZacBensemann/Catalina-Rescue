import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {posix} from 'node:path';
import test from 'node:test';
import ts from 'typescript';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');

// The production image copies an explicit allowlist into a flat server/
// directory. Follow actual static imports, excluding the opt-in local
// account store, so a new relay dependency cannot silently miss a release.
test('Fly image includes every static relay dependency and omits local account storage',()=>{
  const allowed=new Set(read('.dockerignore').split(/\r?\n/).filter(line=>line.startsWith('!')).map(line=>line.slice(1)));
  const runtime=read('Dockerfile').split(/^FROM /m).at(-1);
  const copied=new Set([...runtime.matchAll(/^COPY (.+) \.\/server\/\s*$/gm)].flatMap(m=>m[1].split(/\s+/)));
  for(const file of copied){
    assert.ok(allowed.has(file),file+' missing from build context');
    assert.ok(existsSync(new URL('../'+file,import.meta.url)),file+' missing on disk');
  }
  const seen=new Set();
  function visit(file){
    if(seen.has(file))return;
    assert.ok(copied.has(file),file+' missing from runtime COPY');
    seen.add(file);
    const source=ts.createSourceFile(file,read(file),ts.ScriptTarget.Latest);
    for(const statement of source.statements){
      if(!ts.isImportDeclaration(statement) && !ts.isExportDeclaration(statement))continue;
      const spec=statement.moduleSpecifier?.text;
      if(spec?.startsWith('.'))visit(posix.join(posix.dirname(file),spec));
    }
  }
  visit('server/hosted.mjs');
  for(const file of ['server/accounts.mjs','server/account-store.mjs']){
    assert.ok(!copied.has(file) && !allowed.has(file),file+' must remain local');
  }
});
