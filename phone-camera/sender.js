// Browser-native camera -> one PC only. No recording, microphone or JavaScript frame conversion.
class PhoneCameraSender {
  constructor(hooks) {this.hooks=hooks;this.revision=0;this.stream=null;this.facing='user';this.rotation=0;}
  start(pairing) {
    this.stop();const revision=this.revision;this.pairing=pairing;this.options=PhoneCameraProtocol.options();
    this.hooks.status?.('connecting','Conectando ao seu PC…');
    let peer;try{peer=this.peer=this.hooks.createPeer();}catch{this.fail('Este navegador não conseguiu iniciar a conexão. Abra o link no Safari ou Chrome atualizado.');return;}
    this.timer=setTimeout(()=>this.fail('Não foi possível conectar. Deixe o PC e o celular na mesma rede e escaneie um QR code novo.'),25000);
    peer.on('open',()=>{
      if(this.revision!==revision)return;
      const connection=this.control=peer.connect(pairing.peer,{reliable:true,serialization:'json',metadata:{kind:'veyne-phone-control',session:pairing.session}});
      connection.on('data',async data=>{
        if(this.revision!==revision)return;
        try {
          if(data?.type==='challenge'&&data.session===pairing.session&&/^[a-f0-9]{32}$/.test(data.nonce||'')&&!this.challenged){
            this.challenged=true;const proof=await PhoneCameraProtocol.proof(pairing.secret,data.nonce,peer.id,pairing.session);
            if(this.revision===revision&&connection.open)connection.send({type:'proof',proof});
          }
          if(data?.type==='accepted'&&!this.accepted){this.accepted=true;this.supportsRotation=data.orientation===1&&typeof PhoneCameraProtocol.rotation==='function';this.hooks.features?.({rotation:this.supportsRotation});this.options=PhoneCameraProtocol.options(data.options);await this.capture(revision);}
          if(data?.type==='settings'&&this.accepted)await this.configure(data.options);
          if(data?.type==='stop')this.fail('O Veyne encerrou a conexão. Escaneie um novo QR code para usar novamente.');
        }catch(error){if(this.revision===revision)this.fail(this.message(error));}
      });
      const close=()=>{if(this.revision===revision)this.fail('A conexão foi encerrada. Escaneie um novo QR code no Veyne.');};
      connection.on('close',close);connection.on('error',close);
    });
    peer.on('call',call=>call.close());
    peer.on('connection',connection=>connection.close());
    peer.on('disconnected',()=>{if(this.revision===revision)this.fail('A conexão com o PC foi interrompida. Gere outro QR code.');});
    peer.on('error',()=>{if(this.revision===revision)this.fail('Não foi possível conectar. Confira a internet e gere outro QR code.');});
  }
  constraints() {const {quality,fps}=this.options;return{audio:false,video:{facingMode:{ideal:this.facing},width:{ideal:Math.round(quality*16/9),max:Math.round(quality*16/9)},height:{ideal:quality,max:quality},frameRate:{ideal:fps,max:fps}}};}
  async capture(revision=this.revision) {
    this.hooks.status?.('permission','Autorize a câmera para continuar.');
    clearTimeout(this.timer);this.timer=setTimeout(()=>this.fail('A câmera não abriu. Confira a permissão e escaneie um QR code novo.'),90000);
    const stream=await this.hooks.acquire(this.constraints());
    if(this.revision!==revision){stream.getTracks().forEach(track=>track.stop());return;}
    if(stream.getAudioTracks().length||stream.getVideoTracks().length!==1||stream.getVideoTracks()[0].readyState!=='live'){stream.getTracks().forEach(track=>track.stop());throw Error('A câmera não forneceu vídeo.');}
    this.stream=stream;stream.getVideoTracks()[0].contentHint='motion';this.hooks.stream?.(stream,this.facing);
    const call=this.call=this.peer.call(this.pairing.peer,stream,{metadata:{kind:'veyne-phone-video',session:this.pairing.session},...(this.hooks.sdpTransform?{sdpTransform:this.hooks.sdpTransform}:{})});
    if(!call)throw Error('Não foi possível enviar a câmera ao PC.');
    const close=()=>{if(this.revision===revision&&this.call===call)this.fail('A câmera foi desconectada. Gere outro QR code no PC.');};
    call.on('close',close);call.on('error',close);
    call.peerConnection?.addEventListener('connectionstatechange',()=>{
      if(this.revision!==revision)return;const state=call.peerConnection.connectionState;
      if(state==='connected'){clearTimeout(this.timer);clearTimeout(this.disconnectTimer);void this.tune();this.hooks.status?.('live','Conectado ao Veyne. Mantenha esta página aberta.');}
      if(state==='failed')close();
      if(state==='disconnected'){clearTimeout(this.disconnectTimer);this.disconnectTimer=setTimeout(close,10000);}
    });
    stream.getVideoTracks()[0].addEventListener('ended',()=>{if(this.revision===revision&&this.stream===stream)this.fail('A câmera foi interrompida. Gere outro QR code no PC.');},{once:true});
    this.reportFormat();void this.tune();void this.preferRequestedFps(stream);
  }
  async tune() {
    try{const sender=this.call?.peerConnection?.getSenders().find(item=>item.track?.kind==='video'),parameters=sender?.getParameters();if(!parameters?.encodings?.length)return;
      const ceiling={720:2000000,1080:4000000,1440:6000000}[this.options.quality];
      for(const encoding of parameters.encodings){encoding.maxBitrate=ceiling*(this.options.fps===30?.65:1);encoding.maxFramerate=this.options.fps;}
      parameters.degradationPreference='maintain-framerate';await sender.setParameters(parameters);
    }catch{}
  }
  async configure(options) {
    const revision=this.revision,previous=this.options;this.options=PhoneCameraProtocol.options(options);
    try{if(this.stream)await this.stream.getVideoTracks()[0].applyConstraints(this.constraints().video);if(this.revision!==revision)return;await this.tune();this.reportFormat();}
    catch{if(this.revision===revision){this.options=previous;this.control?.send({type:'camera-error'});this.reportFormat();}}
  }
  async preferRequestedFps(stream) {
    const track=stream?.getVideoTracks()[0],requested={...this.options},revision=this.revision;
    if(!track||requested.fps!==60||!track.getCapabilities)return;
    let current,maximum;try{current=track.getSettings().frameRate;maximum=track.getCapabilities().frameRate?.max;}catch{return;}
    if(!(current>0&&current<59&&maximum>=60))return;
    try{await track.applyConstraints({...this.constraints().video,frameRate:{exact:60}});}catch{}
    if(this.revision!==revision||this.stream!==stream)return;
    if(this.options.fps!==requested.fps||this.options.quality!==requested.quality)await this.configure(this.options);
    else this.reportFormat();
  }
  async flip() {
    if(!this.stream||this.switching)return;
    const revision=this.revision,previous=this.stream,facing=this.facing;this.switching=true;
    this.facing=facing==='user'?'environment':'user';
    // iOS may require releasing the previous camera before opening the other facing mode.
    previous.getTracks().forEach(track=>track.stop());
    try{
      const stream=await this.hooks.acquire(this.constraints());
      if(this.revision!==revision){stream.getTracks().forEach(track=>track.stop());return;}
      this.stream=stream;const track=stream.getVideoTracks()[0];track.contentHint='motion';
      const sender=this.call.peerConnection.getSenders().find(sender=>sender.track?.kind==='video');
      if(!sender)throw Error('Conexão encerrada.');await sender.replaceTrack(track);
      if(this.revision!==revision){stream.getTracks().forEach(track=>track.stop());return;}
      track.addEventListener('ended',()=>{if(this.revision===revision&&this.stream===stream)this.fail('A câmera foi interrompida. Gere outro QR code.');},{once:true});
      this.hooks.stream?.(stream,this.facing);this.reportFormat();void this.preferRequestedFps(stream);
    }catch(error){if(this.revision===revision)this.fail(this.message(error));}finally{this.switching=false;}
  }
  rotate() {if(!this.stream||!this.supportsRotation)return;this.rotation=(this.rotation+90)%360;this.reportFormat();}
  reportFormat() {if(!this.stream)return;const format=PhoneCameraProtocol.format({...this.stream.getVideoTracks()[0].getSettings(),rotation:this.rotation});if(this.control?.open)this.control.send({type:'format',...format});this.hooks.format?.(format);}
  message(error) {return error?.name==='NotAllowedError'?'Permita o acesso à câmera nas configurações deste navegador e escaneie um QR code novo.':error?.name==='NotFoundError'?'Nenhuma câmera foi encontrada neste aparelho.':error?.name==='OverconstrainedError'?'A câmera não suporta esse formato. Escolha outra qualidade no PC.':error?.message||'Não foi possível abrir a câmera.';}
  fail(message) {this.stop();this.hooks.status?.('error',message);}
  stop() {
    ++this.revision;clearTimeout(this.timer);clearTimeout(this.disconnectTimer);
    try{if(this.control?.open)this.control.send({type:'stop'});}catch{}
    this.stream?.getTracks().forEach(track=>track.stop());this.call?.close();this.control?.close();this.peer?.destroy();
    this.stream=null;this.peer=null;this.call=null;this.control=null;this.accepted=false;this.challenged=false;this.supportsRotation=false;this.rotation=0;this.hooks.stream?.(null);this.hooks.features?.({rotation:false});
  }
}
globalThis.PhoneCameraSender=PhoneCameraSender;
if(typeof module!=='undefined')module.exports={PhoneCameraSender};
