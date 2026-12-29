export type TextBlock = { type: 'text'; text: string };
type Source={type:'base64'; media_type:string; data:string};
type Block=TextBlock|{type:'image';source:Source};
type Params={model?:string;max_tokens?:number;thinking?:unknown;system?:string;messages:readonly {role:string;content:string|readonly Block[]}[];output_config?:{format:{type:string;schema:unknown}}};
type Result={content:TextBlock[];parsed_output:unknown;provider:'gpt'|'claude'};
export class ConnectError extends Error { constructor(code:string,message:string,status?:number); code:string; status:number; }
export class SubscriptionClient {constructor(app:string,options?:{directory?:string});messages:{create:(params:Params)=>Promise<Result>;parse:(params:Params)=>Promise<Result>};}
