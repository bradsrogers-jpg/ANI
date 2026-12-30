import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import worker from '../worker.js';
const fixture=readFileSync(new URL('./reference-fixture.txt',import.meta.url),'utf8').trim();
const native=new DatabaseSync(':memory:');
class Statement {
  constructor(sql,args=[]){this.sql=sql;this.args=args;}
  bind(...args){return new Statement(this.sql,args);}
  async first(){return native.prepare(this.sql).get(...this.args)||null;}
  async all(){return {results:native.prepare(this.sql).all(...this.args)};}
  async run(){return native.prepare(this.sql).run(...this.args);}
}
const DB={prepare:sql=>new Statement(sql),async batch(statements){native.exec('BEGIN');try{const result=[];for(const s of statements)result.push(await s.run());native.exec('COMMIT');return result;}catch(e){native.exec('ROLLBACK');throw e;}}};
let imageCalls=0, chatCalls=0,chatInputs=[];
const env={DB,ANI_PASSWORD:'a-long-test-password-123',ANI_SESSION_SECRET:'1234567890123456789012345678901234567890',ANI_DAILY_CHAT_LIMIT:'2',ANI_DAILY_IMAGE_LIMIT:'2',AI:{async run(model,input){
  if(model.includes('flux')){
    assert.equal(model,'@cf/black-forest-labs/flux-2-klein-9b');
    imageCalls++;const form=await new Response(input.multipart.body,{headers:{'Content-Type':input.multipart.contentType}}).formData();
    assert.equal(form.get('width'),'512');assert.equal(form.get('height'),'768');assert.match(form.get('prompt'),/permanent identity reference/);
    const image=form.get('input_image_0');assert.ok(image instanceof Blob);assert.deepEqual(new Uint8Array(await image.arrayBuffer()),new Uint8Array(Buffer.from(fixture.split(',')[1],'base64')));
    return {image:fixture.split(',')[1]};
  }
  assert.equal(input.chat_template_kwargs.enable_thinking,false);
  chatCalls++;chatInputs.push(input.messages);return {response:JSON.stringify({reply:'Hi Brad!',memory:'The user likes red.',scene:'Same character in a red dress at a café.'})};
}}};
let authCookie='';
async function req(route,body,{origin='https://ani.test',auth=true,envOverride=env}={}){
  const headers={Origin:origin,'CF-Connecting-IP':'127.0.0.1'};
  if(auth&&authCookie)headers.Cookie=authCookie;
  const options={headers};
  if(body!==undefined){options.method='POST';headers['Content-Type']='application/json';options.body=JSON.stringify(body);}
  const response=await worker.fetch(new Request('https://ani.test/api/'+route,options),envOverride,{});
  const data=await response.json();return {status:response.status,data,cookie:response.headers.get('set-cookie')};
}
const check=(result,status)=>{assert.equal(result.status,status,JSON.stringify(result.data));return result.data;};
check(await req('session'),200);check(await req('bootstrap'),401);
check(await req('login',{password:'incorrect'}),401);
check(await req('login',{password:env.ANI_PASSWORD},{origin:'https://other.test'}),403);
const login=await req('login',{password:env.ANI_PASSWORD});check(login,200);assert.match(login.cookie,/HttpOnly/);assert.match(login.cookie,/Secure/);authCookie=login.cookie.split(';')[0];
assert.equal(check(await req('session'),200).authenticated,true);
let start=check(await req('bootstrap'),200);assert.equal(start.imageProvider,'cloudflare');assert.equal(start.messages.length,0);assert.equal(start.reference,'');
check(await req('image',{prompt:'red dress'}),400);
check(await req('reference',{image:'data:image/jpeg;base64,abcd'}),400);
check(await req('reference',{image:fixture}),200);
check(await req('settings',{memory:'The user is Brad.',personality:'Casual'}),200);
const first=check(await req('chat',{message:'My favorite color is red. Please wear a red dress.'}),200);
assert.equal(first.reply,'Hi Brad!');assert.equal(first.usage.chat.used,1);assert.match(chatInputs[0][0].content,/The user is Brad/);
const generated=check(await req('image',{prompt:first.scene}),200);assert.equal(generated.saved,true);
const persisted=check(await req('bootstrap'),200);assert.equal(persisted.reference,fixture);assert.equal(persisted.image,fixture);assert.equal(persisted.messages.length,2);assert.equal(persisted.memory,'The user likes red.');
check(await req('chat',{message:'Hello again'}),200);assert.match(chatInputs[1][0].content,/likes red/);assert.equal(chatInputs[1][1].role,'user');
check(await req('chat',{message:'Over the quota'}),429);assert.equal(chatCalls,2);
for(let i=2;i<=10;i++){
  const image=check(await req('image',{prompt:`Scene ${i}`}),200);
  assert.equal(image.usage.image.used,i);
  assert.equal(image.usage.image.limit,null);
}
assert.equal(imageCalls,10);
assert.equal(check(await req('bootstrap'),200).usage.image.used,10);
check(await req('reset-scene',{}),200);assert.equal(check(await req('bootstrap'),200).reference,fixture);assert.equal(check(await req('bootstrap'),200).image,'');
check(await req('clear',{confirm:'no'}),400);check(await req('clear',{confirm:'CLEAR'}),200);
const cleared=check(await req('bootstrap'),200);assert.equal(cleared.memory,'');assert.equal(cleared.messages.length,0);assert.equal(cleared.reference,fixture);assert.equal(cleared.personality,'Casual');
// Exercise the optional AI Horde path without sending the reference or prompt to any real provider.
const hordeEnv={...env,ANI_IMAGE_PROVIDER:'horde',AI:undefined};
const jobId='12345678-1234-4234-8234-123456789abc';let submissions=0,checks=0,cancellations=0,completed=false,censored=false,submitError=null;
const actualFetch=globalThis.fetch;
globalThis.fetch=async(url,init)=>{
  assert.equal(init.headers.apikey,'0000000000');assert.ok(init.headers['Client-Agent']);assert.equal(init.redirect,'error');
  if(url==='https://aihorde.net/api/v2/generate/async'){
    if(submitError)return Response.json(submitError.body,{status:submitError.status});
    const body=JSON.parse(init.body);submissions++;
    assert.equal(body.source_image,fixture.split(',')[1]);assert.equal(body.source_processing,'img2img');assert.equal(body.params.n,1);
    assert.equal(body.shared,false);assert.equal(body.r2,false);assert.equal(body.replacement_filter,true);assert.equal(body.validated_backends,true);
    assert.equal(body.nsfw,submissions===2);assert.equal(body.censor_nsfw,submissions!==2);
    return Response.json({id:jobId},{status:202});
  }
  if(url==='https://aihorde.net/api/v2/generate/check/'+jobId){checks++;return Response.json({done:completed,processing:0,queue_position:3,wait_time:15,is_possible:true});}
  if(url==='https://aihorde.net/api/v2/generate/status/'+jobId){
    if(init.method==='DELETE'){cancellations++;return Response.json({done:true});}
    assert.equal(completed,true);return Response.json({done:true,generations:[{state:censored?'censored':'ok',censored,img:fixture.split(',')[1]}]});
  }
  throw new Error('Unexpected external URL '+url);
};
try{
  const requestHorde=(route,body)=>req(route,body,{envOverride:hordeEnv});
  const hordeStart=check(await requestHorde('bootstrap'),200);
  assert.equal(hordeStart.imageProvider,'horde');assert.equal(hordeStart.imageConfigured,true);assert.equal(hordeStart.aiConfigured,false);
  check(await requestHorde('image',{prompt:'red jacket'}),400);assert.equal(submissions,0);
  check(await req('image-status',{}, {envOverride:hordeEnv,auth:false}),401);
  const queued=check(await requestHorde('image',{prompt:'red jacket',hordeConsent:true}),202);
  assert.equal(queued.pending,true);assert.equal(queued.usage.image.used,11);
  assert.equal(check(await requestHorde('bootstrap'),200).imagePending,true);
  check(await requestHorde('image',{prompt:'duplicate',hordeConsent:true}),202);assert.equal(submissions,1);
  const pending=check(await requestHorde('image-status',{}),202);assert.equal(pending.position,3);
  completed=true;const scene=check(await requestHorde('image-status',{}),200);
  assert.equal(scene.image,fixture);assert.equal(scene.scene,'red jacket');assert.equal(scene.saved,true);
  const loaded=check(await requestHorde('bootstrap'),200);assert.equal(loaded.image,fixture);assert.equal(loaded.reference,fixture);assert.equal(loaded.imagePending,false);assert.equal(loaded.usage.image.used,11);
  completed=false;check(await requestHorde('image',{prompt:'portrait in an evening dress',hordeConsent:true,mature:true}),202);
  check(await requestHorde('image-cancel',{}),200);assert.equal(cancellations,1);check(await requestHorde('image-status',{}),410);
  check(await requestHorde('image',{prompt:'another portrait',hordeConsent:true}),202);completed=true;censored=true;
  check(await requestHorde('image-status',{}),422);assert.equal(check(await requestHorde('bootstrap'),200).scene,'red jacket');
  submitError={status:429,body:{message:'busy',rc:'TooManyPrompts'}};
  assert.match(check(await requestHorde('image',{prompt:'green jacket',hordeConsent:true}),429).error,/TooManyPrompts/);
  const errors=[
    [403,'UntrustedUnsafeIP',503,/outbound network/],
    [403,'AnonForbidden',503,/account key/],
    [403,'KudosUpfront',429,/kudos/],
    [400,'ImageValidationFailed',400,/reference image/],
    [400,'UnsupportedModel',503,/model/],
    [400,'CorruptPrompt',422,/content rules/]
  ];
  for(const [upstream,rc,http,pattern] of errors){
    submitError={status:upstream,body:{rc,message:'sensitive-provider-echo'}};
    const rejected=check(await requestHorde('image',{prompt:'ordinary green dress',hordeConsent:true}),http);
    assert.match(rejected.error,pattern);assert.ok(rejected.error.includes(rc));assert.doesNotMatch(rejected.error,/sensitive-provider-echo/);
    assert.equal(check(await requestHorde('bootstrap'),200).imagePending,false);
  }
  submitError={status:400,body:{errors:{params:'sensitive-echo',sensitive:'private-value'}}};
  const rejected=check(await requestHorde('image',{prompt:'ordinary red dress',hordeConsent:true}),400);
  assert.match(rejected.error,/fields: params/);assert.doesNotMatch(rejected.error,/sensitive|private-value/);
  assert.equal(check(await requestHorde('bootstrap'),200).imagePending,false);
  assert.equal(submissions,3);assert.equal(checks,3);
}finally{globalThis.fetch=actualFetch;}
const simulateChat=choice=>req('chat',{message:'Hello'}, {envOverride:{...env,ANI_DAILY_CHAT_LIMIT:'10',AI:{run:async()=>({choices:[choice]})}}});
assert.match(check(await simulateChat({finish_reason:'length',message:{content:'{"reply":"partial'}}),502).error,/cut off/);
check(await simulateChat({finish_reason:'content_filter',message:{content:null}}),422);
assert.equal(check(await req('bootstrap'),200).messages.length,0);
const normal=check(await simulateChat({finish_reason:'stop',message:{content:'{"reply":"Hello again!"}'}}),200);
assert.equal(normal.reply,'Hello again!');
const logout=await req('logout',{});check(logout,200);assert.match(logout.cookie,/Max-Age=0/);
authCookie='';check(await req('bootstrap'),401);
check(await req('session',undefined,{envOverride:{}}),503);
const staticRes=await worker.fetch(new Request('https://ani.test/'),{ASSETS:{fetch:async()=>new Response('Ani static site')}},{});
assert.equal(await staticRes.text(),'Ani static site');
console.log('PASS: authentication, origin checks, reference validation, Cloudflare multipart, AI Horde queue, persistence, cancellation, censored-result rejection, chat quota, uncapped image usage, resets and logout cookies.');
