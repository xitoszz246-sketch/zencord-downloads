const $=id=>document.getElementById(id);
let pairing,wakeLock;
function status(state,message){document.body.dataset.status=state;$('status').textContent=message;$('connectionBadge').textContent=({connecting:'Conectando…',permission:'Aguardando câmera',live:'Conectado ao PC',error:'Conexão encerrada'})[state]||'Pronto para conectar';$('connect').disabled=state!=='error'&&state!=='ready';$('connect').hidden=['live','error'].includes(state);$('connect').textContent=state==='permission'?'Aguardando permissão…':state==='connecting'?'Conectando…':'Conectar câmera';$('disconnect').hidden=['ready','error'].includes(state);$('flip').disabled=state!=='live';if($('rotate'))$('rotate').disabled=state!=='live';if(state==='error'){void wakeLock?.release().catch(()=>{});wakeLock=null;}}
const camera=new PhoneCameraSender({createPeer:()=>new Peer({debug:0}),acquire:constraints=>navigator.mediaDevices.getUserMedia(constraints),sdpTransform:videoSdp,
 status,stream:stream=>{$('preview').srcObject=stream;$('placeholder').hidden=Boolean(stream);if(stream)void $('preview').play().catch(()=>{});else $('format').textContent='';},
 features:value=>{if($('rotate'))$('rotate').hidden=!value.rotation;if($('orientationHint'))$('orientationHint').hidden=!value.rotation;},
 format:value=>{const display=PhoneCameraProtocol.layout?PhoneCameraProtocol.layout(value.width,value.height,value.rotation):value;PhoneCameraProtocol.paintLayout?.($('preview').parentElement,$('preview'),value.rotation);if($('rotationLabel'))$('rotationLabel').textContent=value.rotation?`Girar · ${value.rotation}°`:'Girar imagem';$('format').textContent=[display.width&&display.height?`${display.width}×${display.height}`:'',value.frameRate?`${Math.round(value.frameRate)} FPS`:''].filter(Boolean).join(' · ');}
});
try{pairing=PhoneCameraProtocol.parse(location.hash);if(top!==self||!isSecureContext||!navigator.mediaDevices?.getUserMedia)throw Error('Abra o link no Safari ou Chrome atualizado, usando o QR code do Veyne.');}
catch(error){status('error',error.message);}
$('connect').onclick=()=>{if(!pairing)return;camera.start(pairing);if(navigator.wakeLock)void navigator.wakeLock.request('screen').then(lock=>wakeLock=lock).catch(()=>{});};
$('flip').onclick=async()=>{$('flip').disabled=true;try{await camera.flip();}finally{$('flip').disabled=!camera.stream;}};
if($('rotate'))$('rotate').onclick=()=>camera.rotate();
$('disconnect').onclick=()=>{camera.stop();status('error','Câmera desligada. Gere outro QR code no PC para conectar novamente.');};
$('preview').addEventListener('resize',()=>{if(camera.stream)camera.reportFormat();});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&camera.peer){camera.stop();status('error','A câmera foi encerrada porque a página ficou em segundo plano. Gere outro QR code no PC.');}});
window.addEventListener('pagehide',()=>{camera.stop();void wakeLock?.release().catch(()=>{});});
