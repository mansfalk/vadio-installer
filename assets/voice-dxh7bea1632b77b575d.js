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
let report = () => {};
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
// How loud its sound is played, from 0 to 1.
let level = 1;

// Fetches LiveKit's client from `address`. From now on `onChange` is told,
// as JSON, how things stand in the room whenever that changes.
export function start(address, onChange) {
  library = address;
  report = onChange;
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
    if (earlier && socket.connection === earlier && earlier !== connection) socket.gone();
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
    // What we share, once the browser was told what that is.
    share: null,
    // The elements that play the voices, by the track.
    voices: new Map(),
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
  call = null;
  microphone?.stop();
  share?.tracks.forEach((track) => track.stop());
  voices.forEach((element) => element.remove());
  screen.srcObject = null;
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
      loudness(level);
      // Shown as soon as it can be. The browser itself still waits for
      // sound that goes with it, and for packets that are late.
      hurry(track.receiver);
    } else {
      const element = track.attach();
      element.muted = ours.deafened;
      document.body.append(element);
      ours.voices.set(track, element);
    }
  });
  on(RoomEvent.TrackUnsubscribed, (track, publication) => {
    if (isShare(publication)) return void track.detach(screen);
    track.detach();
    ours.voices.get(track)?.remove();
    ours.voices.delete(track);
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

// Plays the sound of a share at `level`, from 0 to 1.
export function loudness(wanted) {
  level = wanted;
  screen.volume = level;
  // An iPhone has only this.
  screen.muted = level === 0 || !screen.srcObject?.getAudioTracks().length;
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
  ours.voices.forEach((element) => (element.muted = ours.deafened));
  loudness(level);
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
  for (const stat of (await sender?.getStats())?.values() ?? []) {
    if (stat.type !== "outbound-rtp") continue;
    const before = sharing.counted;
    sharing.counted = { id: stat.id, at: stat.timestamp, frames: stat.framesEncoded, bytes: stat.bytesSent };
    if (before?.id !== stat.id || !stat.frameWidth) continue;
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

// --- What is sent --------------------------------------------------------

// Whether we talk and whether we hear the others, from now on.
export function takePart(muted, deafened) {
  if (!call) return;
  Object.assign(call, { muted, deafened });
  if (!muted) call.trouble = null;
  call.voices.forEach((element) => (element.muted = deafened));
  changed();
  if (call.stage === "joining") return;
  announce(call);
  talk(call);
}

// Turns the microphone on or off until it is as it is wanted. It is only
// opened once it is first on, and then stays open, so that nothing of what
// is said is missed when it is turned on again.
async function talk(ours) {
  if (ours.turning) return;
  ours.turning = true;
  try {
    while (call === ours && (ours.microphone ? ours.microphone.isMuted !== ours.muted : !ours.muted)) {
      if (ours.microphone) {
        await (ours.muted ? ours.microphone.mute() : ours.microphone.unmute());
        continue;
      }
      if (!navigator.mediaDevices) throw new Error("no devices");
      const track = await LiveKit.createLocalAudioTrack({ echoCancellation: true, noiseSuppression: true, autoGainControl: true });
      // Left while the browser asked whether we may be heard.
      if (call !== ours) return track.stop();
      ours.microphone = track;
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
