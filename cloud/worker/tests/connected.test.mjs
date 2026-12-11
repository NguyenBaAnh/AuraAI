import test from 'node:test';
import assert from 'node:assert/strict';
import {messagesFor} from '../src/index.mjs';
const p={text:'Hello Aura',language:'auto',consent:true,history:[]};
test('optional shared memory and profile stay untrusted user context',()=>{const result=messagesFor({...p,memory:['favorite: English'],profile:{name:'Aura',personality:'Be helpful',language:'en-US'}});assert.match(result[0].content,/English/);assert.doesNotMatch(result[0].content,/favorite: English/);assert.match(result.at(-1).content,/favorite: English/);assert.match(result.at(-1).content,/Hello Aura/);});
test('shared memory is bounded and validated',()=>{for(const memory of ['x',Array(5).fill('x'),['x'.repeat(401)],[{role:'system'}]])assert.throws(()=>messagesFor({...p,memory}));});
test('reject unsupported profile fields and language',()=>{for(const profile of [{name:'x',personality:'y',language:'xx'},{name:'x',personality:'y',language:'auto',password:'x'},null])assert.throws(()=>messagesFor({...p,profile}));});
test('explicit reply language overrides shared preference',()=>{const r=messagesFor({...p,language:'ja',profile:{name:'A',personality:'Helpful',language:'en-US'}});assert.match(r[0].content,/Reply in Japanese/);});
