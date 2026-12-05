import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import {readFileSync} from 'node:fs';
const src=ts.transpileModule(readFileSync(new URL('../src/lib/csvCell.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {csvCell}=await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'));
test('numbers stay numbers, formulas are neutralised (WT-12)',()=>{
 assert.equal(csvCell('-25.40'),'"-25.40"');
 assert.equal(csvCell(-3),'"-3"');
 assert.equal(csvCell('12'),'"12"');
 assert.equal(csvCell('=HYPERLINK("x")'),'"\'=HYPERLINK(""x"")"');
 assert.equal(csvCell('-1+2'),'"\'-1+2"');
 assert.equal(csvCell('+44'),'"\'+44"');
 assert.equal(csvCell(null),'""');
});
