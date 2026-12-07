// Audio transport only. Caller must authenticate and authorize signaling before use.
// No automatic microphone access, recording, or public signaling channels.
export class VoiceCallPeer {
  private peer: RTCPeerConnection | null = null;
  private local: MediaStream | null = null;
  private closed = false;
  private starting = false;
  private pending: RTCIceCandidateInit[] = [];
  constructor(private readonly onRemote: (stream: MediaStream) => void,
    private readonly onCandidate: (candidate: RTCIceCandidateInit) => void,
    private readonly onState: (state: RTCPeerConnectionState) => void) {}
  async start(iceServers: RTCIceServer[] = []) {
    if (this.closed || this.peer || this.starting) throw new Error("Call is not available.");
    this.starting = true;
    try {
      const local = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      if (this.closed) { local.getTracks().forEach(t => t.stop()); throw new Error("Call ended."); }
      this.local = local;
      const peer = new RTCPeerConnection({ iceServers, iceTransportPolicy: "relay" });
      this.peer = peer;
      local.getAudioTracks().forEach(track => peer.addTrack(track, local));
      peer.ontrack = event => { if (!this.closed && event.track.kind === "audio") this.onRemote(event.streams[0] ?? new MediaStream([event.track])); };
      peer.onicecandidate = event => { if (!this.closed && event.candidate) this.onCandidate(event.candidate.toJSON()); };
      peer.onconnectionstatechange = () => { if (!this.closed) this.onState(peer.connectionState); };
    } catch (error) { this.close(); throw error; }
    finally { this.starting = false; }
  }
  private connection() {
    if (this.closed || !this.peer) throw new Error("Call is not active.");
    return this.peer;
  }
  async offer() {
    const peer = this.connection();
    const offer = await peer.createOffer();
    await peer.setLocalDescription(offer);
    return offer;
  }
  async answer(offer: RTCSessionDescriptionInit) {
    if (offer.type !== "offer") throw new Error("Invalid offer.");
    const peer = this.connection();
    await this.setRemote(offer);
    const answer = await peer.createAnswer();
    await peer.setLocalDescription(answer);
    return answer;
  }
  async acceptAnswer(answer: RTCSessionDescriptionInit) {
    if (answer.type !== "answer") throw new Error("Invalid answer.");
    await this.setRemote(answer);
  }
  private async setRemote(description: RTCSessionDescriptionInit) {
    const peer = this.connection();
    await peer.setRemoteDescription(description);
    for (const candidate of this.pending.splice(0)) await peer.addIceCandidate(candidate);
  }
  async addCandidate(candidate: RTCIceCandidateInit) {
    if (this.closed) return;
    if (!this.peer?.remoteDescription) {
      if (this.pending.length >= 128) throw new Error("Too many call candidates.");
      this.pending.push(candidate);
      return;
    }
    await this.peer.addIceCandidate(candidate);
  }
  mute(muted: boolean) { this.local?.getAudioTracks().forEach(track => { track.enabled = !muted; }); }
  close() {
    this.closed = true;
    this.pending = [];
    this.local?.getTracks().forEach(track => track.stop());
    this.local = null;
    if (this.peer) {
      this.peer.ontrack = null;
      this.peer.onicecandidate = null;
      this.peer.onconnectionstatechange = null;
      this.peer.close();
      this.peer = null;
    }
  }
}
