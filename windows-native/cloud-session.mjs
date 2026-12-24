import {cloudApi,safeOrigin} from './private.js';

// Only the credential's original HTTPS host may redeem it. No saved credentials,
// cookies in URLs, redirects, arbitrary HTTP paths or desktop device grants.
export function cloudSession(send=cloudApi){
  let origin,token;
  return {
    async login(link){
      if(token||typeof link!=='string'||link.length>400)return false;
      const match=/^(https:\/\/[a-z0-9.-]+)\/profile#(ALX1[a-f0-9]{48})$/.exec(link);
      if(!match||!safeOrigin(match[1])||match[1].includes('..'))return false;
      const response=await send(match[1],'/api/login',JSON.stringify({ticket:match[2]}));
      if(response.status!==200)return false;
      const session=response.headers.get('set-cookie')?.match(/^__Host-alex=([a-f0-9]{64});/)?.[1];
      if(!session)return false;
      origin=match[1];token=session;
      return true;
    },
    async request(path,body){
      if(!token||!['read','manage','save','logout','delete','backup-part','word-file'].includes(path))return new Response(null,{status:401});
      const response=await send(origin,'/api/'+path,JSON.stringify(body),'__Host-alex='+token);
      if(response.status===401||path==='logout')token=undefined;
      return response;
    }
  };
}
