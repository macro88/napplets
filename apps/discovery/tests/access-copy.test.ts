import {test} from 'node:test';
import assert from 'node:assert/strict';
import {accessCopy} from '../src/access-copy.ts';

test('INC is peer messaging and CVM is reviewed external tools',()=>{
  assert.equal(accessCopy('inc',false).name,'Messages between napplets');
  assert.match(accessCopy('inc',false).description,/approved peers/);
  assert.equal(accessCopy('cvm',false).name,'External tools');
  assert.match(accessCopy('cvm',false).description,/encrypted requests to free tools/);
  assert.match(accessCopy('cvm',false).description,/review the provider/);
});
test('every current native capability has a human-readable guest effect',()=>{
  for(const domain of ['shell','identity','storage','theme','relay','resource','upload','link','intent','inc','notify','config','outbox','keys','media','cvm','common']){
    assert.notEqual(accessCopy(domain,false).name,domain);
    assert.ok(accessCopy(domain,false).description.length>20);
  }
});
test('unavailable optional access cannot imply a grant and unknown declarations stay explicit',()=>{
  assert.match(accessCopy('dm',true).description,/will not be granted/);
  assert.match(accessCopy('dm',true).description,/will not work/);
  assert.match(accessCopy('future-domain',false).description,/Unrecognized capability/);
});
