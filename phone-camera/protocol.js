// Shared by the HTTPS mobile page and desktop. Pairing secrets stay in the URL fragment.
const PhoneCameraProtocol = {
  version: 1,
  pageURL: 'https://xitoszz246-sketch.github.io/zencord-downloads/phone-camera/?v=2',
  options(value) {
    return {quality:[720,1080,1440].includes(Number(value?.quality))?Number(value.quality):720,
      fps:[30,60].includes(Number(value?.fps))?Number(value.fps):60};
  },
  random(bytes=16) { return [...crypto.getRandomValues(new Uint8Array(bytes))].map(value=>value.toString(16).padStart(2,'0')).join(''); },
  link(peer,secret,session,base=this.pageURL) {
    const url=new URL(base);url.hash=new URLSearchParams({v:'1',peer,key:secret,session}).toString();return url.href;
  },
  parse(hash) {
    const values=new URLSearchParams(hash.replace(/^#/,''));
    const value={peer:values.get('peer'),secret:values.get('key'),session:values.get('session')};
    if(values.get('v')!=='1'||!/^[a-zA-Z0-9_-]{1,100}$/.test(value.peer||'')||!/^[a-f0-9]{64}$/.test(value.secret||'')||!/^[a-f0-9]{32}$/.test(value.session||''))throw Error('Abra um QR code novo nas opções de câmera do Veyne.');
    return value;
  },
  async key(secret) { return crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']); },
  payload(nonce,peer,session) { return new TextEncoder().encode(`veyne-camera:1:${nonce}:${peer}:${session}`); },
  async proof(secret,nonce,peer,session) { return [...new Uint8Array(await crypto.subtle.sign('HMAC',await this.key(secret),this.payload(nonce,peer,session)))].map(v=>v.toString(16).padStart(2,'0')).join(''); },
  async verify(secret,nonce,peer,session,proof) {
    if(!/^[a-f0-9]{64}$/.test(proof||''))return false;
    return crypto.subtle.verify('HMAC',await this.key(secret),Uint8Array.from(proof.match(/../g),v=>parseInt(v,16)),this.payload(nonce,peer,session));
  },
  format(value) {
    return {width:Math.max(0,Math.min(8192,Math.round(Number(value?.width)||0))),height:Math.max(0,Math.min(8192,Math.round(Number(value?.height)||0))),frameRate:Math.max(0,Math.min(60,Number(value?.frameRate)||0))};
  }
};
globalThis.PhoneCameraProtocol=PhoneCameraProtocol;
if(typeof module!=='undefined')module.exports=PhoneCameraProtocol;
