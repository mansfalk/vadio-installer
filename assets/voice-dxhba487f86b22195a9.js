// The page's side of a room: talking, hearing the others, and watching and
// sending shares. Only this file knows of LiveKit, whose client for browsers it
// drives; src/voice.rs, which calls what is exported here, knows only what
// this says of the room.

// What the app calls these too: the attributes a participant says how they
// take part with (`protocol::presence`), and the topic and the words a
// viewer tells the sharer with how the share arrives.
const YES = "true";
const REPORT_TOPIC = "share-arrival";
const CANNOT_TELL = "?";
const REPORT_INTERVAL = 2000;
// Fewer packets than this say nothing about how many get lost.
const ENOUGH_PACKETS = 100;
// Plenty for one voice, in bits a second, and for what a share sounds like.
const VOICE_BITRATE = 48000;
const SHARE_SOUND_BITRATE = 128000;
// What belongs to a share goes by this name, as from the app, so that
// picture and sound are kept together.
const SHARE_STREAM = "share";

let LiveKit = null;
let library = "";
let meterScript = "";
let filterProgram = "";
let deepScript = "";
let deepProgram = "";
let report = () => {};
// Says whether the microphone transmits when it is this loud, at this time,
// and this likely to be speech, if that is known.
let judge = () => true;
// The room we are in or are joining, with our own part in it.
let call = null;
// What was last said of it.
let said = "";

// The picture of the share being watched, with its sound. There is one,
// and it goes wherever the page has a place for it.
const screen = document.createElement("video");
screen.playsInline = true;
Object.assign(screen.style, { display: "block", width: "100%", height: "100%", objectFit: "contain" });
screen.addEventListener("dblclick", () => fullscreen());
for (const event of ["loadeddata", "emptied"]) screen.addEventListener(event, () => changed());
// Which microphone to use, by its id or none for the system's own, and what
// is done about noise in what it hears: "standard" for what the browser does,
// "strong" for our own filter after that, "strongest" for a heavier one in its
// place. Another choice is another object.
let input = { id: "", noise: "standard" };
// Which speakers, in the same way.
let speakers = "";
// Whether the microphone transmits only while a key is held, and which:
// what the browser calls its place on the keyboard, or "Mouse" and the
// number of the button. It goes on for "release" ms after the key is let go.
let trigger = { hold: false, key: "", release: 0 };
let held = false;

// Fetches LiveKit's client from `address`. From now on `onChange` is told,
// as JSON, how things stand in the room whenever that changes. How loud the
// microphone is, as the script at "meter" measures it, goes to "onLevel",
// which says whether it transmits. The filter that script uses against noise
// is at "filter", and the strongest one at "deep", which the script at
// "deepRunner" runs.
export function start(address, meter, filter, deepRunner, deep, onChange, onLevel) {
  library = address;
  meterScript = meter;
  filterProgram = filter;
  deepScript = deepRunner;
  deepProgram = deep;
  report = onChange;
  judge = onLevel;
  load().catch(() => {});
}

let loading = null;
function load() {
  loading ??= import(library).then(
    () => {
      LiveKit = globalThis.LivekitClient;
      LiveKit.setLogLevel("warn");
    },
    (error) => {
      // To be tried again with the next room.
      loading = null;
      throw error;
    },
  );
  return loading;
}

// --- Reaching the media server -------------------------------------------

// LiveKit's client opens a WebSocket to the media server, which a browser
// does not do with a server no authority vouches for. Whatever opens one to
// a name that ends like this gets a data channel in the connection to the
// vadio server instead, named after the path (see `protocol::browser`).
const INSIDE = ".vadio.invalid";
const PIECE = 16000;
const [MORE_FOLLOWS, LAST_OF_TEXT, LAST_OF_BINARY] = [0, 1, 2];

const addressOf = (server) => `ws://server-${server}${INSIDE}`;
// The connection to each server that is there, by the name above.
const connections = new Map();
const sockets = new Set();

class SocketInside extends EventTarget {
  protocol = "";
  extensions = "";
  binaryType = "arraybuffer";
  bufferedAmount = 0;
  readyState = 0;
  // Whether the room it was opened for was left: it is closed by itself
  // once that is said over it.
  left = false;
  #channel = null;
  #held = [];

  constructor(url) {
    super();
    this.url = url.href;
    this.connection = connections.get(url.hostname);
    sockets.add(this);
    try {
      const channel = this.connection.createDataChannel(url.pathname + url.search);
      channel.binaryType = "arraybuffer";
      // Chrome can hand over what the server says first before it says
      // that the channel is open.
      const early = [];
      channel.onmessage = ({ data }) => early.push(data);
      channel.onopen = async () => {
        this.readyState = 1;
        this.#fire(new Event("open"));
        // One at a time, as from a real WebSocket: LiveKit's client is not
        // ready for the second before it is done with the first.
        while (early.length > 0) {
          await new Promise((done) => setTimeout(done));
          this.#take(new Uint8Array(early.shift()));
        }
        channel.onmessage = ({ data }) => this.#take(new Uint8Array(data));
      };
      channel.onclose = () => this.gone();
      this.#channel = channel;
    } catch {
      // The server is away. Whoever opened this is to hear of it, once
      // they have it.
      setTimeout(() => this.gone());
    }
  }

  send(data) {
    const text = typeof data === "string";
    const bytes = text ? new TextEncoder().encode(data) : new Uint8Array(data.buffer ?? data, data.byteOffset ?? 0, data.byteLength);
    for (let start = 0; start === 0 || start < bytes.length; start += PIECE) {
      const last = start + PIECE >= bytes.length;
      const part = bytes.subarray(start, start + PIECE);
      const piece = new Uint8Array(1 + part.length);
      piece[0] = !last ? MORE_FOLLOWS : text ? LAST_OF_TEXT : LAST_OF_BINARY;
      piece.set(part, 1);
      this.#channel.send(piece);
    }
  }

  close() {
    if (this.readyState < 2) {
      this.readyState = 2;
      this.#channel?.close();
      // Not every browser says so of a channel it was told to close.
      setTimeout(() => this.gone());
    }
  }

  // It is closed, whoever closed it.
  gone() {
    if (this.readyState !== 3) {
      this.readyState = 3;
      sockets.delete(this);
      this.#fire(new CloseEvent("close", { code: 1000, wasClean: true }));
    }
  }

  #take(piece) {
    // One with nothing in it is only a sign that the server is there.
    if (piece.length > 1) this.#held.push(piece.subarray(1));
    if (piece[0] === MORE_FOLLOWS) return;
    const whole = new Uint8Array(this.#held.reduce((length, part) => length + part.length, 0));
    this.#held.reduce((at, part) => (whole.set(part, at), at + part.length), 0);
    this.#held = [];
    const data = piece[0] === LAST_OF_TEXT ? new TextDecoder().decode(whole) : whole.buffer;
    this.#fire(new MessageEvent("message", { data }));
  }

  #fire(event) {
    this[`on${event.type}`]?.(event);
    this.dispatchEvent(event);
  }
}

globalThis.WebSocket = new Proxy(globalThis.WebSocket, {
  construct(real, args) {
    const url = new URL(args[0], location.href);
    return url.hostname.endsWith(INSIDE) ? new SocketInside(url) : Reflect.construct(real, args);
  },
});

// LiveKit's client knows how much a share will need, and says so in what it
// offers the media server. Browsers only heed it in the answer, and would
// else begin with a coarse picture and leave out half of them for seconds.
const START_BITRATE = /;x-google-start-bitrate=\d+/;
// Firefox and Safari send nothing larger or faster than the level of H.264
// the answer names, which is that of a small picture though everybody takes
// more. This one is enough for all a share can be.
const LEVEL = /(profile-level-id=[0-9a-f]{4})[0-9a-f]{2}/gi;
const LEVEL_5_2 = "34";
const heedsLevel = !/chrome/i.test(navigator.userAgent);

const { setRemoteDescription } = RTCPeerConnection.prototype;
RTCPeerConnection.prototype.setRemoteDescription = function (description, ...rest) {
  if (description?.type === "answer") {
    let { sdp } = description;
    const [start] = this.localDescription?.sdp.match(START_BITRATE) ?? [];
    if (start) sdp = sdp.replace(/profile-level-id=[0-9a-f]{6}/gi, `$&${start}`);
    if (heedsLevel) sdp = sdp.replace(LEVEL, (_, profile) => profile + LEVEL_5_2);
    description = { type: "answer", sdp };
  }
  return setRemoteDescription.call(this, description, ...rest);
};

// The connection to `server` is `connection` from now on; without one, the
// server is away.
export function reach(server, connection) {
  const name = new URL(addressOf(server)).hostname;
  const earlier = connections.get(name);
  if (connection) connections.set(name, connection);
  else connections.delete(name);
  for (const socket of [...sockets]) {
    if (earlier && !socket.left && socket.connection === earlier && earlier !== connection) socket.gone();
  }
}

// --- The room ------------------------------------------------------------

// Goes into the room of `server` that `token` is a pass to, out of any
// other. What is said of it from then on carries `number`.
export async function join(number, server, token, muted, deafened) {
  leave();
  const ours = (call = {
    number,
    stage: "joining",
    room: null,
    muted,
    deafened,
    watching: null,
    // Our microphone once it was opened, and why it could not be.
    microphone: null,
    trouble: null,
    // The choice it was opened for, as in "input", and what measures it.
    input: null,
    meter: null,
    // What we share, once the browser was told what that is.
    share: null,
    // What plays the voices and the sound of a share, by the track; how
    // loud each is to be, by the name, where 1 is as it was sent; and what
    // plays those that are to be louder than that.
    voices: new Map(),
    loudness: new Map(),
    streamLoudness: new Map(),
    amplifier: null,
    // What plays that, where it is not to the usual speakers and cannot
    // choose others by itself.
    outlet: null,
    loudOut: null,
    announced: null,
    packets: null,
  });
  changed();
  try {
    await load();
    if (call !== ours) return;
    const room = (ours.room = new LiveKit.Room({
      // A connection for sending and one for receiving, as the app has it.
      singlePeerConnection: false,
      publishDefaults: { audioPreset: { maxBitrate: VOICE_BITRATE }, stopMicTrackOnMute: false },
    }));
    listen(ours, room);
    // Tracks are asked for one by one, so that a share nobody here watches
    // is not downloaded.
    await room.connect(addressOf(server), token, { autoSubscribe: false });
    if (call !== ours) return void room.disconnect();
    ours.stage = "in";
    for (const person of room.remoteParticipants.values()) takeAll(ours, person);
    changed();
    announce(ours);
    talk(ours);
  } catch (error) {
    if (call === ours) ended(whyNotJoined(error));
  }
}

// Leaves the room.
export function leave() {
  if (call) ended(null);
}

// The room is over for us, for `reason` if it was not our wish.
function ended(reason) {
  const { number, room, microphone, share, voices } = call;
  dropAmplifier(call);
  stopMeter(call);
  call = null;
  microphone?.stop();
  share?.tracks.forEach((track) => track.stop());
  voices.forEach(({ stream, element }) => stream || element.remove());
  screen.srcObject = null;
  sockets.forEach((socket) => (socket.left = true));
  room?.disconnect();
  say({ number, stage: "out", reason });
}

function listen(ours, room) {
  const { RoomEvent, ConnectionState } = LiveKit;
  const on = (event, act) =>
    room.on(event, (...what) => {
      if (call !== ours) return;
      act?.(...what);
      changed();
    });
  on(RoomEvent.ParticipantConnected, (person) => takeAll(ours, person));
  // Later, as everybody goes when the connection does, which it only says
  // after that.
  on(RoomEvent.ParticipantDisconnected, () => setTimeout(() => stillShared(ours)));
  on(RoomEvent.ParticipantAttributesChanged);
  on(RoomEvent.ActiveSpeakersChanged);
  on(RoomEvent.AudioPlaybackStatusChanged);
  on(RoomEvent.TrackPublished, (publication, person) => take(ours, publication, person));
  on(RoomEvent.TrackUnpublished, () => stillShared(ours));
  on(RoomEvent.TrackSubscribed, (track, publication, person) => {
    // Only what was asked for should arrive, but whatever else does is let
    // go of unseen and unheard.
    if (!isWanted(ours, publication, person)) return publication.setSubscribed(false);
    if (isShare(publication)) {
      track.attach(screen);
      if (track.kind === LiveKit.Track.Kind.Audio) {
        ours.voices.set(track, { name: person.identity, stream: true, element: screen, source: null, gain: null });
      }
      playVoices(ours);
      // Shown as soon as it can be. The browser itself still waits for
      // sound that goes with it, and for packets that are late.
      hurry(track.receiver);
    } else {
      const element = track.attach();
      document.body.append(element);
      playThroughSpeakers(element);
      ours.voices.set(track, { name: person.identity, stream: false, element, source: null, gain: null });
      playVoices(ours);
    }
  });
  on(RoomEvent.TrackUnsubscribed, (track, publication) => {
    const voice = ours.voices.get(track);
    if (isShare(publication)) {
      track.detach(screen);
    } else {
      track.detach();
      voice?.element.remove();
    }
    voice?.source?.disconnect();
    voice?.gain?.disconnect();
    ours.voices.delete(track);
    playVoices(ours);
  });
  on(RoomEvent.TrackMuted, ({ source }, person) => {
    // Not by us: the microphone was unplugged, or taken from the page.
    const microphone = person === room.localParticipant && source === LiveKit.Track.Source.Microphone;
    if (microphone && !ours.muted && !ours.turning) {
      microphoneFailed(ours, "The microphone is gone.");
    }
  });
  room.on(RoomEvent.DataReceived, (data, person, _, topic) => {
    if (call === ours && topic === REPORT_TOPIC) heardFrom(ours, person, new TextDecoder().decode(data));
  });
  on(RoomEvent.ConnectionStateChanged, (state) => {
    if (ours.stage === "joining") return;
    ours.stage = state === ConnectionState.Connected ? "in" : "away";
  });
  on(RoomEvent.Reconnected, () => {
    // It may be a new connection, in which nothing was asked for and
    // nothing is known of us.
    room.remoteParticipants.forEach((person) => takeAll(ours, person));
    stillShared(ours);
    ours.announced = null;
    announce(ours);
  });
  room.on(RoomEvent.Disconnected, (reason) => {
    // While joining, whoever is waiting for that hears of it.
    if (call === ours && ours.stage !== "joining") ended(whyOut(reason));
  });
}

function whyNotJoined(error) {
  console.warn("the room could not be joined:", error);
  if (!LiveKit) return "This page did not load completely. Check your connection and reload it.";
  // What it says when the server was there but no voice came through.
  if (/pc connection/i.test(error?.message ?? "")) {
    return "The server answers, but voice does not get through to it from here. A firewall on either side can be the reason.";
  }
  return "The room could not be joined. Try again in a moment.";
}

function whyOut(reason) {
  const { DisconnectReason } = LiveKit;
  switch (reason) {
    case DisconnectReason.DUPLICATE_IDENTITY:
      return "You came into the room on another device.";
    case DisconnectReason.PARTICIPANT_REMOVED:
      return "You were put out of the room.";
    default:
      return "The connection to the room was lost.";
  }
}

// --- What is received ----------------------------------------------------

function isShare({ source }) {
  const { Source } = LiveKit.Track;
  return source === Source.ScreenShare || source === Source.ScreenShareAudio;
}

// Whether to receive a track: every voice, and the picture and sound of
// the share being watched. The app sends nothing else, so anything else,
// such as a camera, is not taken.
function isWanted(ours, publication, person) {
  const { Source, Kind } = LiveKit.Track;
  const { kind, source } = publication;
  if (kind === Kind.Audio && source === Source.Microphone) return true;
  const share = kind === (source === Source.ScreenShare ? Kind.Video : Kind.Audio) && isShare(publication);
  return share && ours.watching === person.identity;
}

function take(ours, publication, person) {
  const wanted = isWanted(ours, publication, person);
  if (publication.isDesired !== wanted) publication.setSubscribed(wanted);
}

function takeAll(ours, person) {
  person.trackPublications.forEach((publication) => take(ours, publication, person));
}

function hurry(receiver) {
  // By either name the browser knows it by; one that knows neither waits
  // as long as it finds right.
  if (!receiver) return;
  try {
    if ("jitterBufferTarget" in receiver) receiver.jitterBufferTarget = 0;
    if ("playoutDelayHint" in receiver) receiver.playoutDelayHint = 0;
  } catch (error) {
    console.warn("the share may be shown late:", error);
  }
}

const shareOf = (person) => person?.getTrackPublication(LiveKit.Track.Source.ScreenShare);

// Stops watching a share that is over. While the connection is away there
// is no telling.
function stillShared(ours) {
  if (call !== ours || ours.room.state !== LiveKit.ConnectionState.Connected) return;
  if (ours.watching && !shareOf(ours.room.remoteParticipants.get(ours.watching))) watch(null);
}

// Receives the share of whoever goes by `name`, and no other; or none.
export function watch(name) {
  const ours = call;
  const nobody = !name;
  if (!ours?.room || ours.watching === (name ?? null)) return;
  if (!nobody && !shareOf(ours.room.remoteParticipants.get(name))) return;
  ours.watching = name ?? null;
  ours.packets = null;
  ours.room.remoteParticipants.forEach((person) => takeAll(ours, person));
  if (nobody) screen.srcObject = null;
  changed();
  announce(ours);
}

// Shows the share being watched in `place`.
export function show(place) {
  place.append(screen);
  // Being moved stops it.
  screen.play().catch(() => {});
}

// Shows our own share in `place`, without its sound, which is heard already.
export function showOwn(place) {
  const picture = call?.share?.tracks.find((track) => track.kind === "video");
  if (!picture) return;
  const own = document.createElement("video");
  own.muted = own.playsInline = true;
  Object.assign(own.style, { display: "block", width: "100%", height: "100%", objectFit: "contain" });
  own.srcObject = new MediaStream([picture]);
  place.replaceChildren(own);
  own.play().catch(() => {});
}

// Plays whoever goes by `name`, or if "stream" what they share, at "wanted",
// where 1 is as it was sent, for as long as we are in this room.
export function setLoudness(name, stream, wanted) {
  if (!call) return;
  (stream ? call.streamLoudness : call.loudness).set(name, wanted);
  playVoices(call);
}

// Plays every voice, and the sound of a share, as loud as it is to be. An element plays none louder
// than it was sent, and on an iPhone none quieter either; those go through
// an amplifier, while their element, which keeps the browser receiving
// them, is silent. All others are left to the elements, which a browser
// plays with the least trouble.
function playVoices(ours) {
  // A share without sound is played as such, which no browser holds back.
  if (![...ours.voices.values()].some(({ stream }) => stream)) screen.muted = true;
  for (const [track, voice] of ours.voices) {
    // Hearing nobody leaves a share that is watched to be heard.
    const chosen = (voice.stream ? ours.streamLoudness : ours.loudness).get(voice.name) ?? 1;
    const wanted = ours.deafened && !voice.stream ? 0 : chosen;
    const { element } = voice;
    element.volume = Math.min(wanted, 1);
    const does = wanted === 0 || Math.abs(element.volume - wanted) < 0.01;
    const amplified = !does && amplify(ours, track, voice);
    element.muted = wanted === 0 || amplified;
    if (voice.gain) voice.gain.gain.value = amplified ? wanted : 0;
  }
}

// Has `voice`, which is that of `track`, go through the amplifier. Says
// whether it does: a browser may hold it back for a while, or not have it.
function amplify(ours, track, voice) {
  try {
    if (!ours.amplifier) {
      ours.amplifier = new AudioContext();
      ours.amplifier.addEventListener("statechange", () => call === ours && playVoices(ours));
      ours.loudOut = loudOut(ours);
    }
    const { amplifier } = ours;
    if (amplifier.state !== "running") {
      amplifier.resume().catch(() => {});
      return false;
    }
    if (!voice.gain) {
      voice.source = amplifier.createMediaStreamSource(new MediaStream([track.mediaStreamTrack]));
      voice.gain = amplifier.createGain();
      voice.source.connect(voice.gain).connect(ours.loudOut);
    }
    return true;
  } catch (error) {
    console.warn("this cannot be made louder:", error);
    return false;
  }
}

// Where the amplifier plays to.
function loudOut(ours) {
  const { amplifier } = ours;
  if (!speakers) return amplifier.destination;
  if (amplifier.setSinkId) {
    amplifier.setSinkId(speakers).catch(() => {});
    return amplifier.destination;
  }
  const out = amplifier.createMediaStreamDestination();
  ours.outlet = new Audio();
  ours.outlet.srcObject = out.stream;
  playThroughSpeakers(ours.outlet);
  ours.outlet.play().catch(() => {});
  return out;
}

function dropAmplifier(ours) {
  for (const voice of ours.voices.values()) {
    voice.source?.disconnect();
    voice.gain?.disconnect();
    voice.source = voice.gain = null;
  }
  ours.amplifier?.close().catch(() => {});
  if (ours.outlet) ours.outlet.srcObject = null;
  ours.amplifier = ours.outlet = null;
}

// Shows the share on all of the screen, or no longer.
export function fullscreen() {
  if (document.fullscreenElement) document.exitFullscreen();
  else if (screen.requestFullscreen) screen.requestFullscreen().catch(() => {});
  // All that an iPhone has.
  else screen.webkitEnterFullscreen?.();
}

// Plays what the browser did not let the page play by itself. It has to
// be asked for with a click.
export async function hear() {
  const ours = call;
  await ours?.room?.startAudio().catch(() => {});
  if (!ours || call !== ours) return;
  // Starting it lets everybody be heard.
  playVoices(ours);
  changed();
}

// Tells whoever shares how much of it got lost on the way here, which
// they cannot see, or at least that it is still being watched.
async function tellSharer() {
  const ours = call;
  const sharer = ours?.watching;
  if (!sharer || ours.stage !== "in") return;
  const track = shareOf(ours.room.remoteParticipants.get(sharer))?.track;
  let lost = null;
  for (const stat of (await track?.receiver?.getStats())?.values() ?? []) {
    if (stat.type !== "inbound-rtp") continue;
    const before = ours.packets;
    ours.packets = { id: stat.id, received: stat.packetsReceived, lost: stat.packetsLost };
    if (before?.id !== stat.id) continue;
    const gone = Math.max(0, stat.packetsLost - before.lost);
    const sent = stat.packetsReceived - before.received + gone;
    if (sent >= ENOUGH_PACKETS) lost = (gone * 100) / sent;
  }
  if (call !== ours || ours.watching !== sharer) return;
  const words = new TextEncoder().encode(lost === null ? CANNOT_TELL : lost.toFixed(1));
  await ours.room.localParticipant.publishData(words, { reliable: true, topic: REPORT_TOPIC, destinationIdentities: [sharer] });
}
setInterval(() => tellSharer().catch(() => {}), REPORT_INTERVAL);

// --- Our own share -------------------------------------------------------

// Whether this browser lets a page share a screen. Those of phones do not.
export function canShare() {
  return !!navigator.mediaDevices?.getDisplayMedia;
}

// Whether the browser can share what is heard as well. It does not say so;
// but one that cannot does not know this wish about it either.
export function canShareSound() {
  return !!navigator.mediaDevices?.getSupportedConstraints().suppressLocalAudioPlayback;
}

// Has the browser ask what to share, and sends it: pictures of at most
// `width` by `height`, `fps` of them a second, at `bitrate` bits a second,
// and with `sound` what is heard of it. It only asks right after a click.
export async function share(width, height, fps, sound, bitrate) {
  const ours = call;
  if (ours?.stage !== "in" || ours.share || ours.choosing) return;
  sound = sound && canShareSound();
  ours.choosing = true;
  let stream;
  try {
    stream = await navigator.mediaDevices.getDisplayMedia(whatToShare(width, height, fps, sound));
  } catch (error) {
    // Choosing nothing is no trouble.
    if (error?.name !== "NotAllowedError") shareFailed(ours, error, sound);
    return;
  } finally {
    ours.choosing = false;
  }
  const tracks = stream.getTracks();
  // Left while the browser asked.
  if (call !== ours) return tracks.forEach((track) => track.stop());
  const { Source } = LiveKit.Track;
  const { localParticipant } = ours.room;
  const [picture] = stream.getVideoTracks();
  const [heard] = stream.getAudioTracks();
  const surface = picture.getSettings().displaySurface ?? null;
  const sharing = (ours.share = { tracks, bitrate, surface, sound: !!heard, sent: false, counted: null, figures: null });
  // Chrome takes a screen for writing that hardly changes, and would never
  // use more than a part of the bitrate, however coarse a game looks.
  picture.contentHint = "motion";
  // The browser has a button of its own for it, and a window can be closed.
  picture.addEventListener("ended", () => ours.share === sharing && unshare());
  try {
    await localParticipant.publishTrack(picture, {
      source: Source.ScreenShare,
      name: "screen",
      stream: SHARE_STREAM,
      // As the app sends it: one stream for everybody, in the coding that
      // graphics cards know best, and when there is too much to do with
      // fewer pictures rather than less sharp ones.
      videoCodec: "h264",
      simulcast: false,
      backupCodec: false,
      degradationPreference: "maintain-resolution",
      screenShareEncoding: { maxBitrate: bitrate, maxFramerate: fps },
    });
    if (heard && ours.share === sharing) {
      await localParticipant.publishTrack(heard, {
        source: Source.ScreenShareAudio,
        name: "screen-audio",
        stream: SHARE_STREAM,
        audioPreset: { maxBitrate: SHARE_SOUND_BITRATE },
        forceStereo: true,
        // Quiet passages are part of it, not gaps to skip.
        dtx: false,
        red: false,
      });
    }
    // Stopped before it had begun.
    if (ours.share !== sharing) return takeDown(ours, sharing);
    sharing.sent = true;
    changed();
    if (sound && !heard) tell({ notice: soundless(surface) });
    measure().catch(() => {});
  } catch (error) {
    if (ours.share !== sharing) return;
    unshare();
    shareFailed(ours, error, false);
  }
}

function whatToShare(width, height, fps, sound) {
  // What everybody in the room says is played by this page. Where the
  // browser cannot leave that out of what all of the computer plays, that
  // is not on offer, or they would hear themselves.
  const withoutUs = navigator.mediaDevices.getSupportedConstraints().restrictOwnAudio;
  return {
    video: { width: { max: width }, height: { max: height }, frameRate: { ideal: fps, max: fps } },
    audio: sound && { echoCancellation: false, noiseSuppression: false, autoGainControl: false, restrictOwnAudio: true },
    systemAudio: withoutUs ? "include" : "exclude",
    windowAudio: "window",
    // It would show itself in itself, without end.
    selfBrowserSurface: "exclude",
    surfaceSwitching: "include",
  };
}

// Why a share has no sound though it was asked for.
function soundless(surface) {
  const { restrictOwnAudio } = navigator.mediaDevices.getSupportedConstraints();
  if (surface === "monitor" && !restrictOwnAudio) {
    return "Your share has no sound: this browser can only share that of a tab. Share a tab instead, or update the browser.";
  }
  return "Your share has no sound. To share it too, stop sharing, choose again, and turn on the switch for it in the browser's own dialog.";
}

function shareFailed(ours, error, withSound) {
  console.warn("nothing could be shared:", error);
  if (call !== ours) return;
  // A browser that cannot record the sound does not give the picture either.
  const otherwise = withSound ? "Try again without its sound, or choose something else." : "Try again, or choose something else.";
  tell({ notice: `The screen could not be shared. ${otherwise}` });
}

// Shares nothing any more.
export function unshare() {
  const ours = call;
  const sharing = ours?.share;
  if (!sharing) return;
  ours.share = null;
  takeDown(ours, sharing);
  changed();
}

function takeDown(ours, { tracks }) {
  for (const track of tracks) {
    track.stop();
    ours.room.localParticipant.unpublishTrack(track).catch(() => {});
  }
}

// Sends no more than `bitrate` bits a second of the share's picture from
// now on.
export function limit(bitrate) {
  if (!call?.share) return;
  call.share.bitrate = bitrate;
  hold(call).catch(() => {});
}

async function hold({ room, share }) {
  const sender = shareOf(room.localParticipant)?.track?.sender;
  const parameters = sender?.getParameters();
  const encoding = parameters?.encodings?.[0];
  if (!encoding || encoding.maxBitrate === share.bitrate) return;
  encoding.maxBitrate = share.bitrate;
  await sender.setParameters(parameters);
}

// Finds out how our share is going.
async function measure() {
  const ours = call;
  const sharing = ours?.share;
  if (!sharing?.sent) return;
  // A connection made anew begins with what was first asked for.
  await hold(ours);
  const sender = shareOf(ours.room.localParticipant)?.track?.sender;
  const stats = [...((await sender?.getStats())?.values() ?? [])];
  for (const stat of stats) {
    if (stat.type !== "outbound-rtp") continue;
    const before = sharing.counted;
    // What the server says it misses of it.
    const answer = stats.find((other) => other.type === "remote-inbound-rtp" && other.localId === stat.id);
    const missed = answer?.packetsLost ?? 0;
    sharing.counted = { id: stat.id, at: stat.timestamp, frames: stat.framesEncoded, bytes: stat.bytesSent, missed };
    if (before?.id !== stat.id || !stat.frameWidth) continue;
    // What viewers miss is weighed against it.
    if (call === ours) {
      tell({
        missed: Math.max(0, missed - before.missed),
        bytes: Math.max(0, stat.bytesSent - before.bytes),
        pictures: Math.max(0, stat.framesEncoded - before.frames),
      });
    }
    const seconds = (stat.timestamp - before.at) / 1000;
    sharing.figures = {
      width: stat.frameWidth,
      height: stat.frameHeight,
      fps: Math.round((stat.framesEncoded - before.frames) / seconds),
      kbps: Math.round(((stat.bytesSent - before.bytes) * 8) / 1000 / seconds),
      encoder: stat.encoderImplementation ?? null,
    };
  }
  if (ours.share === sharing) changed();
}
setInterval(() => measure().catch(() => {}), REPORT_INTERVAL);

// Passes on what somebody says of how much of our share gets lost on the
// way to them. Anybody in the room can say so, and only those who watch it
// are to hold it back.
function heardFrom(ours, person, words) {
  if (!ours.share || person?.attributes.watching !== ours.room.localParticipant.identity) return;
  const lost = words === CANNOT_TELL ? null : Number(words);
  if (!Number.isNaN(lost)) tell({ viewer: person.identity, lost });
}

// --- Microphones and speakers --------------------------------------------

const canChooseSpeakers = "setSinkId" in HTMLMediaElement.prototype;
// The speakers the browser let us have when asked for them.
const picked = new Map();

// Talks into the microphone with this id and plays through these speakers
// from now on, where none is what the system uses.
export function useSound(microphone, wanted, noise) {
  if (input.id !== microphone || input.noise !== noise) {
    input = { id: microphone, noise };
    if (call && call.stage !== "joining") talk(call);
  }
  if (speakers === wanted) return;
  speakers = wanted;
  playAllThroughSpeakers();
  if (!call?.amplifier) return;
  // It is made anew for these.
  dropAmplifier(call);
  playVoices(call);
}

function playAllThroughSpeakers() {
  playThroughSpeakers(screen);
  call?.voices.forEach(({ element }) => playThroughSpeakers(element));
  if (call?.outlet) playThroughSpeakers(call.outlet);
}

// Speakers that are not there, or not yet allowed, leave it with those the
// system uses.
async function playThroughSpeakers(element) {
  if (!canChooseSpeakers || element.sinkId === speakers) return;
  try {
    await element.setSinkId(speakers);
  } catch (error) {
    console.warn("the speakers chosen cannot be used:", error);
    if (element.sinkId) element.setSinkId("").catch(() => {});
  }
}

// Says which microphones and speakers there are.
export async function lookForDevices(trouble = null) {
  const found = (await navigator.mediaDevices?.enumerateDevices().catch(() => null)) ?? [];
  const of = (kind) => found.filter((device) => device.kind === kind);
  // Some browsers list the system's own choice as devices of their own.
  const own = ["default", "communications"];
  const named = (devices) => devices.filter(({ deviceId, label }) => deviceId && label && !own.includes(deviceId)).map(({ deviceId, label }) => [deviceId, label]);
  const microphones = of("audioinput");
  const asks = !!navigator.mediaDevices?.selectAudioOutput;
  const out = new Map([...named(of("audiooutput")), ...picked]);
  const devices = {
    microphones: named(microphones),
    speakers: [...out],
    // Until the page may use one, they have no names.
    hidden: !navigator.mediaDevices || (microphones.length > 0 && !microphones.some(({ label }) => label)),
    choosable: canChooseSpeakers && (asks || out.size > 0),
    asks,
    trouble,
  };
  report(JSON.stringify({ devices }));
}

// Has the browser ask whether we may use the microphone, and looks again.
export async function askForDevices() {
  let trouble = null;
  try {
    (await record(input)).stop();
  } catch (error) {
    trouble = whyUnheard(error);
  }
  await lookForDevices(trouble);
}

// Has the browser ask which speakers we may use. It only asks right after
// a click.
export async function pickSpeakers() {
  try {
    const { deviceId, label } = await navigator.mediaDevices.selectAudioOutput();
    picked.set(deviceId, label);
  } catch (error) {
    // Choosing none is no trouble.
    const none = error?.name === "NotAllowedError";
    return lookForDevices(none ? null : "The browser found no other speakers.");
  }
  await lookForDevices();
}

navigator.mediaDevices?.addEventListener?.("devicechange", () => {
  lookForDevices();
  // LiveKit's client may now choose speakers of its own; and ours may be
  // back.
  setTimeout(playAllThroughSpeakers, 1000);
});

// Opens the microphone with this id, or the system's own if there is none
// or it is not there.
async function record({ id }) {
  const { mediaDevices } = navigator;
  if (!mediaDevices) throw new Error("no devices");
  const open = async (deviceId) => {
    const audio = { deviceId, echoCancellation: true, noiseSuppression: true, autoGainControl: true };
    return (await mediaDevices.getUserMedia({ audio })).getAudioTracks()[0];
  };
  if (id) {
    try {
      // Chrome takes no notice of one that is only preferred.
      return await open({ exact: id });
    } catch (error) {
      if (!["OverconstrainedError", "NotFoundError"].includes(error?.name)) throw error;
    }
  }
  return open({ ideal: "default" });
}

// --- What is sent --------------------------------------------------------

// Whether we talk and whether we hear the others, from now on.
export function takePart(muted, deafened) {
  if (!call) return;
  Object.assign(call, { muted, deafened });
  if (!muted) call.trouble = null;
  playVoices(call);
  changed();
  if (call.stage === "joining") return;
  announce(call);
  talk(call);
}

// Whether the microphone is as it is wanted.
const asWanted = ({ microphone, muted, ...ours }) => (microphone ? microphone.isMuted === muted && ours.input === input : muted);

// Turns the microphone on or off, and changes it for another, until it is
// as it is wanted. It is only
// opened once it is first on, and then stays open, so that nothing of what
// is said is missed when it is turned on again.
async function talk(ours) {
  if (ours.turning) return;
  ours.turning = true;
  try {
    while (call === ours && !asWanted(ours)) {
      if (ours.microphone && ours.input === input) {
        await (ours.muted ? ours.microphone.mute() : ours.microphone.unmute());
        gate(ours);
        continue;
      }
      const wanted = input;
      let recorded;
      // Chrome does not change what it does to the sound of a microphone
      // that is open.
      const same = ours.microphone && ours.input.id === wanted.id;
      if (same) {
        stopMeter(ours);
        ours.recorded.stop();
      }
      try {
        recorded = await record(wanted);
      } catch (error) {
        // The one that is open goes on.
        if (!ours.microphone || same || call !== ours) throw error;
        console.warn("the other microphone does not work:", error);
        ours.input = wanted;
        tell({ notice: whyUnheard(error) });
        continue;
      }
      // Left while the browser asked whether we may be heard.
      if (call !== ours) return recorded.stop();
      ours.input = wanted;
      // By now it says what each is called.
      lookForDevices();
      // Playing through chosen speakers may only be allowed with it.
      playAllThroughSpeakers();
      if (ours.microphone) {
        await ours.microphone.replaceTrack(recorded, false).catch((error) => {
          recorded.stop();
          throw error;
        });
        continue;
      }
      // LiveKit's client wants a context for what is done to the sound, and
      // stops doing it when its own goes. Ours uses none of these.
      const track = new LiveKit.LocalAudioTrack(recorded, undefined, false, {});
      track.setAudioContext = async () => {};
      track.source = LiveKit.Track.Source.Microphone;
      ours.microphone = track;
      await track.setProcessor(new Listener(ours));
      if (ours.muted) await track.mute();
      await ours.room.localParticipant.publishTrack(track, { source: LiveKit.Track.Source.Microphone, name: "microphone" });
    }
  } catch (error) {
    console.warn("the microphone does not work:", error);
    if (call === ours) microphoneFailed(ours, whyUnheard(error));
  } finally {
    ours.turning = false;
  }
  changed();
}

function microphoneFailed(ours, trouble) {
  stopMeter(ours);
  if (ours.microphone) {
    const { mediaStreamTrack } = ours.microphone;
    ours.room.localParticipant.unpublishTrack(mediaStreamTrack).catch(() => {});
    ours.microphone.stop();
  }
  Object.assign(ours, { microphone: null, muted: true, trouble });
  announce(ours);
}

function whyUnheard(error) {
  switch (error?.name) {
    case "NotAllowedError":
      return "The browser does not let this page use the microphone. You can allow it next to the page's address.";
    case "NotFoundError":
      return "No microphone was found.";
    default:
      return navigator.mediaDevices
        ? "The microphone could not be used. Another program may have it."
        : "The browser only lets a page with a secure address (https) use the microphone.";
  }
}

// --- When it is sent -----------------------------------------------------

// Lets what the microphone hears through, or not. A microphone that is on
// but not heard for the moment is not muted, and nobody is told.
function gate(ours) {
  const { microphone, meter, sent } = ours;
  if (!microphone || !sent) return;
  const open = trigger.hold ? held : (meter?.open ?? true);
  const through = open && !microphone.isMuted;
  if (sent.enabled !== through) sent.enabled = through;
}

// Whether we are heard right now.
export function isTransmitting() {
  return !!call?.microphone && !call.microphone.isMuted && !!call.sent?.enabled;
}

// What stands between the microphone and what is sent, in the way LiveKit's
// client has for that: it comes here with every microphone it opens, also
// when it opens one by itself because the last was unplugged.
class Listener {
  name = "microphone";
  // What is sent in place of what the microphone hears, if anything is.
  processedTrack = undefined;
  over = false;

  constructor(ours) {
    this.ours = ours;
  }

  init(options) {
    return this.restart(options);
  }

  async restart({ track }) {
    const { ours } = this;
    ours.recorded = track;
    let clean;
    const strongest = ours.input.noise === "strongest";
    if ((strongest || ours.input.noise === "strong") && ours.unfiltered !== ours.input) {
      clean = await withoutNoise(ours, track);
    }
    if (clean && strongest) goDeep(ours);
    // Left meanwhile.
    if (this.over) return stopMeter(ours);
    this.processedTrack = clean;
    ours.sent = clean ?? track;
    if (clean) gate(ours);
    else onlyMeasure(ours, track);
  }

  async destroy() {
    this.over = true;
    stopMeter(this.ours);
  }
}

// How long the filter may take to start, or to go on after the browser held
// it back, before the microphone is sent without it.
const FILTER_PATIENCE = 3000;

// The microphone "heard" without the noise in it, measured on the way; none
// if that does not work here.
async function withoutNoise(ours, heard) {
  let meter;
  try {
    const program = await loadFilter();
    // The rate the filter is made for. Some browsers only take a microphone
    // at the rate of the speakers, which is close enough as a rule.
    try {
      meter = await startListening(ours, heard, program, new AudioContext({ sampleRate: 48000 }));
    } catch (error) {
      if (error === TAKEN) throw error;
      const context = new AudioContext();
      if (context.sampleRate < 44000 || context.sampleRate > 48000) {
        context.close().catch(() => {});
        throw new Error(`the sound here has ${context.sampleRate} samples a second`);
      }
      meter = await startListening(ours, heard, program, context);
    }
    const { context, node } = meter;
    const out = context.createMediaStreamDestination();
    out.channelCount = 1;
    node.connect(out);
    await soon(meter.running);
    if (ours.meter !== meter) throw TAKEN;
    const [clean] = out.stream.getAudioTracks();
    clean.enabled = false;
    let waiting = null;
    const stateChanged = () => {
      if (ours.meter !== meter) return;
      clearTimeout(waiting);
      if (context.state === "running") return;
      waiting = setTimeout(() => ours.meter === meter && context.state !== "running" && unfiltered(ours, "it was held back"), FILTER_PATIENCE);
    };
    context.addEventListener("statechange", stateChanged);
    node.addEventListener("processorerror", () => ours.meter === meter && unfiltered(ours, "it stopped"));
    stateChanged();
    return clean;
  } catch (error) {
    if (error === TAKEN) return undefined;
    stopMeter(ours);
    ours.unfiltered = ours.input;
    cannotFilter(error);
    return undefined;
  }
}

// Goes on without the filter, until another choice is made.
function unfiltered(ours, why) {
  ours.unfiltered = ours.input;
  cannotFilter(why);
  // Has LiveKit's client come to the listener again.
  ours.microphone?.setMediaStreamTrack(ours.recorded, true).catch((error) => console.warn("the microphone could not be changed:", error));
}

function cannotFilter(error) {
  console.warn("the noise filter does not work:", error);
  tell({ notice: "Strong noise suppression does not work here right now. The browser's own is used instead." });
}

// The choice of the strongest filter that this device turned out too slow
// for. Until another choice is made it is not tried again.
let tooHeavy = null;

// Gives the meter the strongest filter once it is there, which takes a while
// the first time. Until then, and if it does not work, the strong one goes on.
async function goDeep(ours) {
  const { meter, input } = ours;
  if (tooHeavy === input) return;
  try {
    const program = await loadDeepFilter();
    if (ours.meter !== meter) return;
    const { port1, port2 } = new MessageChannel();
    const runner = (meter.deep = new Worker(deepScript));
    runner.addEventListener("error", (event) => ours.meter === meter && notDeep(ours, event.message));
    runner.postMessage({ program, port: port1 }, [port1]);
    meter.node.port.postMessage(port2, [port2]);
  } catch (error) {
    if (ours.meter === meter) notDeep(ours, error);
  }
}

// The strongest filter is not used, or not any more.
function notDeep({ meter, input }, why) {
  meter.deep?.terminate();
  meter.node.port.postMessage(null);
  console.warn("the strongest noise filter does not work:", why);
  const slow = why === "slow";
  if (slow) tooHeavy = input;
  tell({
    notice: slow
      ? "This device is too slow for the strongest noise suppression. Strong is used instead."
      : "The strongest noise suppression does not work here right now. Strong is used instead.",
  });
}

let deepLoading = null;
function loadDeepFilter() {
  deepLoading ??= fetch(deepProgram)
    .then((answer) => {
      if (!answer.ok) throw new Error(`the filter was not there: ${answer.status}`);
      return answer.arrayBuffer();
    })
    .then((program) => WebAssembly.compile(program))
    .catch((error) => {
      // To be tried again the next time.
      deepLoading = null;
      throw error;
    });
  return deepLoading;
}

const soon = (promise) =>
  Promise.race([promise, new Promise((_, fail) => setTimeout(() => fail(new Error("it did not start")), FILTER_PATIENCE))]);

let filterLoading = null;
function loadFilter() {
  filterLoading ??= fetch(filterProgram)
    .then((answer) => {
      if (!answer.ok) throw new Error(`the filter was not there: ${answer.status}`);
      return answer.arrayBuffer();
    })
    .catch((error) => {
      // To be tried again the next time.
      filterLoading = null;
      throw error;
    });
  return soon(filterLoading);
}

// Measures the microphone "heard" from now on, in a copy, as nothing is heard
// in what is not let through. While it cannot be measured, all is let through.
async function onlyMeasure(ours, heard) {
  stopMeter(ours);
  const copy = heard.clone();
  copy.enabled = true;
  try {
    const { context, node } = await startListening(ours, copy, null, new AudioContext());
    // Nothing comes out of it, but some browsers only run what is heard.
    node.connect(context.destination);
  } catch (error) {
    copy.stop();
    if (error !== TAKEN) console.warn("the microphone cannot be measured, so it transmits all the time:", error);
  }
}

// What ends the start of a meter that is not wanted any more.
const TAKEN = new Error("the microphone was let go of, or changed");

// Has the meter listen to "heard" in "context", with the filter "program" if
// there is one.
async function startListening(ours, heard, program, context) {
  stopMeter(ours);
  const meter = (ours.meter = { open: true, context, copy: program ? null : heard, node: null, deep: null, running: null });
  gate(ours);
  try {
    const source = context.createMediaStreamSource(new MediaStream([heard]));
    await context.audioWorklet.addModule(meterScript);
    if (ours.meter !== meter) throw TAKEN;
    const node = (meter.node = new AudioWorkletNode(context, "meter", {
      channelCount: 1,
      channelCountMode: "explicit",
      outputChannelCount: [1],
      processorOptions: { filter: program },
    }));
    // The time in a context starts from nothing, and what judges goes by one
    // time for all of them.
    const since = performance.now() - context.currentTime * 1000;
    meter.running = new Promise((ok, fail) => {
      node.addEventListener("processorerror", () => fail(new Error("the meter stopped")));
      node.port.onmessage = ({ data }) => {
        ok();
        if (ours.meter !== meter) return;
        if (data.notDeep) return notDeep(ours, data.notDeep);
        const [level, at, speech] = data;
        meter.open = judge(level, since + at, speech);
        gate(ours);
      };
    });
    meter.running.catch(() => {});
    source.connect(node);
    // Held back by the browser, or by a call on a phone.
    context.addEventListener("statechange", () => {
      if (ours.meter !== meter || context.state === "running") return;
      meter.open = true;
      gate(ours);
      context.resume().catch(() => {});
    });
    // The microphone was unplugged. LiveKit's client opens another.
    heard.addEventListener("ended", () => {
      if (ours.meter !== meter) return;
      meter.open = true;
      gate(ours);
    });
    if (context.state !== "running") context.resume().catch(() => {});
    return meter;
  } catch (error) {
    context.close().catch(() => {});
    throw error;
  }
}

function stopMeter(ours) {
  const { meter } = ours;
  ours.meter = null;
  meter?.copy?.stop();
  meter?.deep?.terminate();
  if (meter && meter.context.state !== "closed") meter.context.close().catch(() => {});
}

// Has the microphone transmit while "key" is held, if "hold", or else while
// it is loud enough.
export function transmitWhile(hold, key, release) {
  if (trigger.hold !== hold || trigger.key !== key) held = false;
  trigger = { hold, key, release };
  if (call) gate(call);
}

let letGo = null;
function press(down) {
  clearTimeout(letGo);
  const now = (is) => {
    held = is;
    if (call) gate(call);
  };
  if (down) now(true);
  else if (held) letGo = setTimeout(() => now(false), trigger.release);
}

// Whether there are keys to hold. Phones have none.
export function canHoldKeys() {
  return matchMedia("(any-hover: hover)").matches;
}

// How long to wait for the key to be chosen.
const CHOOSE_TIME = 10000;
let choosing = null;

// Says which key or mouse button is pressed next, or none for Escape.
export function chooseKey() {
  stopChoosing();
  choosing = setTimeout(() => chosen(null), CHOOSE_TIME);
}

export function stopChoosing() {
  if (choosing) chosen(null);
}

function chosen(key) {
  clearTimeout(choosing);
  choosing = null;
  report(JSON.stringify({ key }));
}

// Whether what is typed there is written.
const isWritten = ({ target, key }) => key?.length === 1 && !!target?.closest?.("input:not([type=radio], [type=checkbox], [type=range]), textarea, [contenteditable]");

function pressed(event, code, down) {
  if (choosing && down) {
    // It does nothing else, such as closing the settings.
    event.preventDefault();
    event.stopImmediatePropagation();
    return chosen(code === "Escape" ? null : { code, key: event.key ?? "" });
  }
  if (!trigger.hold || !code || code !== trigger.key || !call) return;
  // Letting go counts wherever it happens.
  if (!down) press(false);
  if (isWritten(event)) return;
  event.preventDefault();
  if (down) press(true);
}

for (const [name, down] of [["keydown", true], ["keyup", false]]) {
  addEventListener(name, (event) => event.code && pressed(event, event.code, down), true);
}
// The left and right buttons are needed for everything else.
for (const [name, down] of [["mousedown", true], ["mouseup", false]]) {
  addEventListener(name, (event) => ![0, 2].includes(event.button) && pressed(event, `Mouse${event.button}`, down), true);
}
// Letting go is not heard of while another window is in front.
addEventListener("blur", () => press(false));

// Lets the room know how we take part, unless it already knows.
async function announce(ours) {
  if (ours.announcing) return;
  ours.announcing = true;
  try {
    while (call === ours) {
      const now = { muted: String(ours.muted), deafened: String(ours.deafened), watching: ours.watching ?? "" };
      const words = JSON.stringify(now);
      if (ours.announced === words) break;
      await ours.room.localParticipant.setAttributes(now);
      ours.announced = words;
    }
  } catch (error) {
    console.warn("the room was not told how we take part:", error);
  } finally {
    ours.announcing = false;
  }
}

// --- What is said of it --------------------------------------------------

// Says how things stand in the room, if that is news.
function changed() {
  if (call) say(standing(call));
}

// Says something else than how things stand.
function tell(news) {
  report(JSON.stringify({ number: call.number, ...news }));
}

function say(now) {
  const words = JSON.stringify(now);
  if (words !== said) report((said = words));
}

function standing({ number, stage, room, watching, trouble, share }) {
  const { ScreenShareAudio } = LiveKit?.Track.Source ?? {};
  const people = [...(room?.remoteParticipants.values() ?? [])].map((person) => ({
    name: person.identity,
    muted: person.attributes.muted === YES,
    deafened: person.attributes.deafened === YES,
    watching: person.attributes.watching || null,
    sharing: !!shareOf(person),
    sound: !!person.getTrackPublication(ScreenShareAudio),
    speaking: person.isSpeaking,
  }));
  return {
    number,
    stage,
    people,
    watching,
    picture: !!watching && screen.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA,
    trouble,
    sharing: share?.sent ? { surface: share.surface, sound: share.sound, figures: share.figures } : null,
    speaking: !!room?.localParticipant.isSpeaking,
    silent: stage === "in" && !room.canPlaybackAudio,
  };
}
