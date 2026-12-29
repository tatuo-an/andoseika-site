import {readFile} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {randomUUID} from 'node:crypto';
const base=()=>process.env.AI_CONNECT_DIR|| (process.platform==='win32'?path.join(process.env.LOCALAPPDATA||os.homedir(),'AIConnect'):path.join(os.homedir(),'.config','AIConnect'));
const apps=new Set(['sns','admin','tane','ocr-test']);
export class ConnectError extends Error {constructor(code,message,status=503){super(message);this.code=code;this.status=status;}}
function check(v,code,msg){if(!v)throw new ConnectError(code,msg,400);}
export async function connectRequest(app,job,{fetchImpl=fetch,directory=base(),id=randomUUID()}={}){
 check(apps.has(app),'invalid_app','未対応アプリです。');let c;try{c=JSON.parse(await readFile(path.join(directory,'clients',app+'.json'),'utf8'))}catch{throw new ConnectError('connector_not_running','AI Connectを同じPCで起動してください。')}
 if(c.version!==1||c.app!==app||typeof c.origin!=='string'||!/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(c.origin)||!/^[-_A-Za-z0-9]{43}$/.test(c.token||''))throw new ConnectError('invalid_connector_config','AI Connectのローカル設定が不正です。');
 let res;try{res=await fetchImpl(c.origin+'/v1/generate',{method:'POST',redirect:'error',headers:{'Content-Type':'application/json',Authorization:'Bearer '+c.token},body:JSON.stringify({id,job}),signal:AbortSignal.timeout(900000)})}catch{throw new ConnectError('connector_unavailable','AI Connectに到達できません。再送や有料APIへの切替は行いません。')}
 let j;try{j=await res.json()}catch{throw new ConnectError('invalid_connector_response','AI Connectの応答が不正です。')}
 if(!res.ok)throw new ConnectError(typeof j.error?.code==='string'?j.error.code:'connector_error',typeof j.error?.message==='string'?j.error.message:'AI Connectで処理を停止しました。',res.status);
 if(j.provider!==job.provider||typeof j.text!=='string'||!j.text.trim()||(job.schema&&(!j.parsed||typeof j.parsed!=='object')))throw new ConnectError('incomplete_result','完了した有効な応答を確認できません。');return j;
}
export function translateRequest(params){
 check(params&&Array.isArray(params.messages)&&params.messages.length,'invalid_request','メッセージがありません。');let image=false;
 const messages=params.messages.map(m=>{check(m.role==='user','unsupported_role','ユーザーメッセージのみ対応する移行アダプターです。');const input=typeof m.content==='string'?[{type:'text',text:m.content}]:m.content;check(Array.isArray(input),'invalid_request','入力形式が不正です。');const parts=input.map(p=>{if(p.type==='text')return {type:'text',text:p.text};if(p.type==='image'&&p.source?.type==='base64'){image=true;return {type:'image',mime:p.source.media_type,data:p.source.data}}throw new ConnectError('unsupported_input','未対応の入力です。',400)});return {role:'user',parts}});
 const provider=image?'gpt':(process.env.AI_CONNECT_TEXT_PROVIDER||'gpt');check(['gpt','claude'].includes(provider),'invalid_provider','AI_CONNECT_TEXT_PROVIDERをgptまたはclaudeに設定してください。');
 check(params.system===undefined||typeof params.system==='string','unsupported_system','未対応のシステム指示形式です。');
 let instructions=params.system||'ユーザーの指定を正確に守って回答してください。';if(Number.isInteger(params.max_tokens))instructions+='\n出力は必要な範囲に絞り、元の出力上限目安（'+params.max_tokens+'トークン）を超えないようにしてください。';
 const fmt=params.output_config?.format;if(fmt)check(fmt.type==='json_schema'&&fmt.schema,'unsupported_schema','未対応の出力形式です。');
 return {provider,instructions,messages,...(fmt?{schema:fmt.schema}:{})};
}
// Small, intentionally subscription-only subset of Anthropic's Messages interface.
// It never loads an Anthropic/OpenAI SDK or API key and has no fallback path.
export class SubscriptionClient {
 constructor(app,options={}){this.app=app;this.options=options;this.messages={create:params=>this.run(params),parse:params=>this.run(params)};}
 async run(params){const job=translateRequest(params),r=await connectRequest(this.app,job,this.options);return {content:[{type:'text',text:r.text}],parsed_output:r.parsed,provider:r.provider};}
}
