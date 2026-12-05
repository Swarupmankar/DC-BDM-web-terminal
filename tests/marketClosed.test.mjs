import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import {readFileSync} from 'node:fs';
const load=async file=>import('data:text/javascript;base64,'+Buffer.from(ts.transpileModule(readFileSync(new URL(file,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText).toString('base64'));
const {isMarketClosed,MARKET_CLOSED_AFTER_MS,marketClosedMessage,closeBlockedReason}=await load('../src/lib/freshness.ts');
const {parseFeedTime}=await load('../src/lib/serverClock.ts');
test('a symbol whose last book is old has a closed market; an open or unknown one does not',()=>{
  const now=Date.UTC(2026,11,5,12);
  assert.equal(isMarketClosed({symbol:'EURUSD',bid:1,ask:1,sourceTs:now-30*3600_000},now),true);
  assert.equal(isMarketClosed({symbol:'EURUSD',bid:1,ask:1,sourceTs:now-MARKET_CLOSED_AFTER_MS-1},now),true);
  assert.equal(isMarketClosed({symbol:'EURUSD',bid:1,ask:1,sourceTs:now-5000},now),false);
  assert.equal(isMarketClosed({symbol:'EURUSD',bid:1,ask:1},now),false);
  assert.equal(isMarketClosed(undefined,now),false);
  assert.match(marketClosedMessage('XAUUSD'),/XAUUSD market is closed/);
});
test('the feed time of a weekend-old book is kept, so the closed market is recognised',()=>{
  const now=Date.UTC(2026,11,6,12); // Sunday
  const friday=Date.UTC(2026,11,4,22);
  assert.equal(parseFeedTime(friday,now),friday);
  assert.equal(parseFeedTime(now-8*86400000,now),undefined);
  assert.equal(parseFeedTime(now+2*86400000,now),undefined);
});
test('close is blocked when the market is closed, or when a connected feed has no price for the symbol (NO_PRICE)',()=>{
  const now=Date.UTC(2026,11,5,12);
  const fresh={symbol:'EURUSD',bid:1,ask:1,sourceTs:now-2000};
  assert.equal(closeBlockedReason('EURUSD',fresh,true,now),undefined);
  assert.match(closeBlockedReason('EURUSD',{...fresh,sourceTs:now-26*3600_000},true,now),/market is closed/);
  assert.match(closeBlockedReason('EURUSD',undefined,true,now),/No live price for EURUSD/);
  // A feed outage does not block: the engine may still be able to close.
  assert.equal(closeBlockedReason('EURUSD',undefined,false,now),undefined);
});
