import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import {readFileSync} from 'node:fs';
const src=ts.transpileModule(readFileSync(new URL('../src/lib/liveSocketBase.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {liveSocketBase}=await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'));
test('the live-positions socket only opens on https (NB-03)',()=>{
 assert.equal(liveSocketBase('https://api.example.com/'),'https://api.example.com');
 assert.equal(liveSocketBase(' https://api.example.com/platform '),'https://api.example.com/platform');
 assert.equal(liveSocketBase('http://api.example.com',false),undefined);
 assert.equal(liveSocketBase('http://api.example.com',true),undefined);
 assert.equal(liveSocketBase('http://localhost:3001',true),'http://localhost:3001');
 assert.equal(liveSocketBase('http://localhost:3001',false),undefined);
 assert.equal(liveSocketBase('https://user:pw@api.example.com'),undefined);
 assert.equal(liveSocketBase('ws://api.example.com'),undefined);
 assert.equal(liveSocketBase(''),undefined);
 assert.equal(liveSocketBase(undefined),undefined);
});
