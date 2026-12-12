// Reorder only native video payloads through PeerJS's supported sdpTransform hook.
// Keep every fallback, RTX association and all audio/ICE attributes.
function videoSdp(sdp, options = {}) {
  if (typeof sdp !== 'string') return sdp;
  const ending = sdp.includes('\r\n') ? '\r\n' : '\n';
  const start = Number.isFinite(options?.startBitrateKbps) && options.startBitrateKbps > 0
    ? Math.round(Math.min(6000, Math.max(250, options.startBitrateKbps))) : 0;
  const preferences = [...new Set((Array.isArray(options?.preferredCodecs) ? options.preferredCodecs : []).slice(0, 16)
    .filter(key => typeof key === 'string' && /^(?:AV1|H265|VP9|H264(?::[a-f\d]{4})?)$/.test(key)).concat('H264'))];
  return sdp.split(/(?=^m=)/m).map(section => {
    if (!section.startsWith('m=video ')) return section;
    const lines = section.split(ending), media = lines[0].split(' ');
    const offered = media.slice(3), names = new Map(), profiles = new Map(), repair = new Map(), packetized = new Set();
    for (const line of lines) {
      const codec = /^a=rtpmap:(\d+) (H264|H265|AV1|VP9)\/90000(?:\s|$)/i.exec(line);
      if (codec) names.set(codec[1], codec[2].toUpperCase());
      const params = /^a=fmtp:(\d+) (.*)$/i.exec(line);
      if (params) {
        const apt = /(?:^|;)\s*apt=(\d+)(?:;|$)/i.exec(params[2]);
        if (apt) repair.set(params[1], apt[1]);
        if (/(?:^|;)\s*packetization-mode=1(?:;|$)/i.test(params[2])) packetized.add(params[1]);
        const profile = /(?:^|;)\s*profile-level-id=([a-f\d]{4})[a-f\d]{2}(?:;|$)/i.exec(params[2]);
        if (profile) profiles.set(params[1], profile[1].toLowerCase());
      }
    }
    const preferred = [...new Set(preferences.flatMap(key => {
      const [name, profile] = key.split(':');
      return offered.filter(id => names.get(id) === name && (!profile || profiles.get(id) === profile))
        .sort((a, b) => Number(packetized.has(b)) - Number(packetized.has(a)));
    }))];
    if (!preferred.length) return section;
    if (start) {
      for (const id of preferred) {
        let index = lines.findIndex(line => line.startsWith(`a=fmtp:${id} `));
        if (index < 0) {
          index = lines.findIndex(line => line.startsWith(`a=rtpmap:${id} `)) + 1;
          lines.splice(index, 0, `a=fmtp:${id} x-google-start-bitrate=${start}`);
          continue;
        }
        const params = lines[index].slice(lines[index].indexOf(' ') + 1).split(';')
          .map(value => value.trim()).filter(value => value && !/^x-google-start-bitrate\s*=/i.test(value));
        lines[index] = `a=fmtp:${id} ${params.join(';')};x-google-start-bitrate=${start}`;
      }
    }
    const first = preferred.flatMap(id => [id, ...offered.filter(candidate => repair.get(candidate) === id)]);
    const promoted = new Set(first);
    lines[0] = [...media.slice(0,3), ...first, ...offered.filter(id => !promoted.has(id))].join(' ');
    return lines.join(ending);
  }).join('');
}
if (typeof module !== 'undefined') module.exports = { videoSdp };
