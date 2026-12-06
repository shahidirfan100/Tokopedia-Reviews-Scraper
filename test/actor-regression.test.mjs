import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
const source = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');

const declaration = source.match(/const normalizeReviewItem = [\s\S]+?\n};/)[0];
const normalize = new Function('cleanUrl', 'removeEmptyValuesDeep', declaration + '; return normalizeReviewItem')((v) => v, (v) => v);
const row = (reviewCreateTime) => normalize({ rawReview: { id: 'R1', reviewCreateTime }, productContext: { productId: 'P1' } });
test('invalid and missing timestamps do not drop the review', () => {
  for (const t of [1e20, null, undefined, ' ', false, 'invalid']) {
    assert.equal(row(t).review_id, 'R1');
    assert.equal(row(t).review_time_iso, undefined);
  }
});
test('valid numeric, string and epoch timestamps retain their meaning', () => {
  assert.equal(row(1700000000).review_time_iso, '2023-11-14T22:13:20.000Z');
  assert.equal(row('1700000000').review_time_iso, '2023-11-14T22:13:20.000Z');
  assert.equal(row(0).review_time_iso, '1970-01-01T00:00:00.000Z');
});

async function run(pages, input) {
  const calls=[],ids=[];
  const Actor={init:async()=>{},getInput:async()=>input,exit:async()=>{},fail:async(message)=>{throw new Error(message)}};
  const Dataset={pushData:async(rows)=>ids.push(...rows.map((r)=>r.review_id))};
  class Impit {
    async fetch(url, options) {
      const payload=JSON.parse(options.body);
      const {variables, operationName}=payload;
      calls.push(payload);
      const data=operationName === 'getMiniProductInfo'
        ? {productrevGetMiniProductInfo:{product:{id:'123456789'}}}
        : {productrevGetProductReviewList:{
            list:(pages[variables.page-1] || []).map((id)=>({id, message:'Fixture'})),
            hasNext:variables.page<pages.length,
          }};
      return {status:200,headers:{get:()=> 'application/json'},json:async()=>({data})};
    }
  }
  const code=source.replace(/^import .*;\n/gm,'');
  const fn=new Function('Actor','Dataset','Impit','log','sleep','undiciFetch','return (async()=>{'+code+'})()');
  await fn(Actor,Dataset,Impit,{warning(){},info(){},exception(){}},async()=>{},()=>{throw Error('Unexpected fallback')});
  return {ids,calls};
}
const batch=(start,count)=>Array.from({length:count},(_,i)=>String(start+i));
test('applies the default and explicit caps to URL and product ID searches',async()=>{
  const start='https://www.tokopedia.com/test-shop/test-product';
  const normal=await run([batch(1,30)],{product_url:start});
  assert.equal(normal.ids.length,20);
  assert.equal(normal.calls[0].operationName,'getMiniProductInfo');
  const small=await run([batch(1,8)],{product_url:'123456789',results_wanted:3,sort_by:'date desc'});
  assert.deepEqual(small.ids,['1','2','3']);
  assert.equal(small.calls[0].variables.sortBy,'date desc');
  assert.equal(small.calls[0].variables.productID,'123456789');
  await assert.rejects(run([],{}), /Provide a Tokopedia/);
});
test('large multi-page result counts unique review IDs and honors page limits',async()=>{
  const large=await run([batch(1,50),batch(46,50),batch(96,20)],{product_url:'123456789',results_wanted:100});
  assert.equal(large.ids.length,100);
  assert.equal(new Set(large.ids).size,100);
  assert.equal(large.calls.length,3);
  const pageCap=await run([batch(1,50),batch(51,50)],{product_url:'123456789',results_wanted:100,max_pages:1});
  assert.equal(pageCap.ids.length,50);
  assert.equal(pageCap.calls.length,1);
});
