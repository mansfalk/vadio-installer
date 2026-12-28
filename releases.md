# Releases

What changed in each version, for the people who use it. The installed
app updates itself; the server is downloaded and started again by whoever
runs it.

## 0.12.0

Works together with apps and servers from 0.9.0 on. The changes are in the
app and the page; the server does the same as at 0.10.1.

### For everybody

- **Invite people with a link.** "Invite people" now gives a link instead
  of a code. On Windows it opens a page where your friend chooses:
  - **Open in the app** starts the app, or brings it to the front, with
    the invitation filled in;
  - **Use it in the browser** goes on right there;
  - **Get the app for Windows** downloads it.

  On other systems the page goes straight on in the browser. Like the code,
  the link holds the server's password, so send it in private.
  - Codes still work, and the link can be pasted wherever a code can.
  - "Open in the app" works once this version has been started. Apps up to
    0.11.0 can't read a pasted link either; the page also shows the code,
    which they can.
  - A link to a server you have already just shows it. If its password is
    new, the app has it filled in for you to save.
- **Firefox reaches a server by its name**, such as `friends.example.org`,
  and no longer only by its IP address. The page looks the name up with
  Cloudflare's public name service, which therefore learns it. A name that
  is not public, such as one inside a Tailscale network, still needs
  another browser or the IP address.
- **Easier to see which room you are in**: it is marked in the list,
  together with everybody in it, and its name stands out at the bottom.

### For whoever runs a server

- Nothing to do. A server at 0.9.0 or later can be left as it is. If
  yours runs on a machine with more than one network address, see 0.10.1.

## 0.11.0

Works together with apps and servers from 0.9.0 on. The changes are in the
app and the page; the server does the same as at 0.10.1.

### For everybody

- **Shared screens freeze far less and stay sharp** when the way to the
  server loses packets, as it can over the internet:
  - the app no longer sends bursts of extra data to test the line, which
    could stop the picture for a second about once a minute. Whoever
    shares needs this version; viewers get the good of it with an older
    one too;
  - a share no longer stays blurry for minutes after a short disturbance.
    This goes for sharing from the page as well;
  - when a picture is lost, the app goes on in under a second instead of
    after more than three.
- **Less delay when watching in the app.** On a connection that loses
  packets, pictures were held back by up to 400 ms. With a server close by
  it is now about 100 ms. A share could also stand still for up to a
  minute once the connection had recovered; that is fixed.
- **A share has a tab of its own** beside the chats, in the app and on the
  page. The share and the chat take turns in the middle, so the picture
  gets all the room. While you read a chat, the share goes on small in its
  corner; click it to go back.
- **Full screen in the app**, with the button in the row of tabs or a
  double click on the picture. Escape leads back.
- **A share in a window of its own** in the app, for example on another
  screen.
- **See what you are sharing**: "Your share" shows a small live picture of
  it, which can be hidden.

### For whoever runs a server

- Nothing to do. A server at 0.9.0 or later can be left as it is. If
  yours runs on a machine with more than one network address, see 0.10.1.

## 0.10.1

Works together with apps and servers at 0.9.0 and 0.10.0. The fix is in
the server; the app and the page do the same as at 0.10.0.

### For whoever runs a server

- **Voice gets through on a machine with more than one network address**,
  for example one that also runs Tailscale. With `public_address` set, the
  server could listen for voice on only one of its addresses. When the
  router passed voice on to another, people saw the rooms but could not
  join them: the app said `wait_pc_connection timed out`, and the page
  that voice does not get through. Now the server answers on all of them.
  - Update the server if this happened to you. There is nothing to change
    in `server.toml`.
  - Firewall rules added to work around it, such as `nft` rules that
    rewrite the address of UDP port 7879, can be removed.
  - People who join a room are now also told the server's addresses on
    its own networks, such as `192.168.x.x`.

## 0.10.0

Works together with apps and servers at 0.9.0; nothing changed between
them.

### For everybody

- **The page in a browser now does nearly all the app does.** New there:
  - the chat of the room you are in, and pinning a chat beside a share;
  - the menu on a person: volume up to 200 %, muting them for yourself,
    mentioning them, and what admins can do. Streams can be played
    louder too;
  - choosing the microphone and, where the browser allows it, the
    speakers;
  - the microphone only transmits while you speak, or while you hold a
    key. The key only works while the page is in front;
  - inviting people, linking another device, changing a server, becoming
    an admin and the list of members;
  - a sound for new messages, and a room list that can be dragged wider.

  Only sharing a part of a screen still needs the app.
- **Noise suppression in the browser**, with the same choices as in the
  app. It starts out as Strongest, which also takes out whistling and
  music. If a device is too slow for that, the page says so and uses
  Strong.
- **New installs of the app start out with the strongest noise
  suppression.** If you have the app already, yours stays as it is; it is
  in the settings under "Noise suppression".
- The chat of a room no longer stays at "Loading the chat..." after
  leaving the room and coming right back.
- A chat message the server refuses always goes back into the box. Of
  several sent quickly, one could be lost.

### For whoever runs a server

- Nothing to do. The server does the same as at 0.9.0, so it can be left
  as it is.

## 0.9.0

Apps and servers at 0.8.0 and 0.8.1 still work together with this
version. Using a browser and linking devices need both the server and
the app at 0.9.0.

### For everybody

- **vadio in a browser.** At <https://mansfalk.github.io/vadio-installer/>
  there is a page that looks and works much like the app, with nothing to
  install: rooms with voice, watching and sharing screens, and the
  server's chat. It also fits a phone's screen. To get in, paste an
  invitation made with the app at 0.9.0; older ones don't work there. The
  page goes straight to the server.
  - To share a screen with its sound, use Chrome or Edge, and turn on the
    switch for sound in the browser's own dialog. Firefox and Safari
    can't share sound, but they play what others share.
  - Firefox only reaches a server by its IP address, not by a name such
    as `friends.example.org`.
  - Not there yet: the rooms' own chats, volume for each person, choosing
    devices, push-to-talk, and sharing only a part of a screen.
- **Share a part of a screen or window**, for instance the middle of a
  very wide one. When choosing what to share, press the button "Share only
  a part of it" on its picture, then drag a frame or take one of the usual
  parts.
- **One name on several devices.** "Link another device" in the server's
  menu makes a code, good once and for ten minutes. On the other
  computer, paste it as the address under "Add a server"; in a browser,
  paste it where an invitation goes. The devices then count as one person,
  with the same name, admin rights and messages. Joining a room on one
  takes you out of it on the other.
- A chat message that was on its way when the connection was lost goes
  back into the box, with a note, instead of disappearing.

### For whoever runs a server

- **Update the server to let browsers in.** They use the same port as the
  app, over TCP, so there is nothing to set up. Then send new invitations
  to those who want to use one (see [Browsers](hosting.md#browsers)).
- The server makes two new files, `browser-cert.pem` and
  `browser-key.pem`. Keep them with your backup: without them, everybody
  who uses a browser needs a new invitation.
- Linked devices are kept in `names.toml`. If you go back to an older
  server, it drops them, and they have to be linked again.
- The media server packed in is now LiveKit 1.14.1, which has security
  fixes.

## 0.8.1

Works together with apps and servers at 0.8.0; nothing changed between
them.

### For everybody

- **Joining a room no longer hangs.** Leaving or changing rooms while the
  app was still joining one could leave it stuck at joining, without
  sound or video, until it was started again.
- Everything that is wrong is shown under the rooms. Before, a microphone
  that worked could hide that the speakers did not.
- An admin who is refused when putting somebody out, banning them or
  making them an admin from the menu on their name is told why.
- Escape closes every menu and dialog, also the newer ones such as
  "Members" and the invitation.
- The box for the code under "Become admin" can be typed in at once every
  time it is opened, not only the first.

### For whoever runs a server

- Nothing to do. The server does the same as at 0.8.0, so it can be
  updated whenever it suits.

## 0.8.0

The app and the server have to be updated together this time: an app
at 0.8.0 does not get in under a name it took before on any server, and
whoever runs a server has something to do (see below). Rooms, voice,
sharing and chat are otherwise as they were.

### For everybody

- **A new look, and a choice of colours.** The app is dark grey with
  white for what stands out; under "Look" in the settings there are five
  more themes to choose from.
- **Your name on each server has to be taken anew.** What proves a name
  is yours is made differently from this version on. Once whoever runs
  the server has freed the names (below), the first to connect under a
  name has it, as on a new server.
- Invitation codes now start with `vadio-invite1.`. A code made with an
  earlier version is no longer read: make a new one.

### For whoever runs a server

- The server's program is called `vadio-server`, and the files on the
  release page are named after it. No setting changes.
- **Free the names when you update.** Stop the server, delete
  `names.toml` next to `server.toml`, and start the new server. Do it
  once everybody is about to update: somebody who connects with an older
  app afterwards takes their name the old way, and is turned away again
  when they update, until you delete their name from `names.toml`.
- **The admins go with the names.** With `names.toml` gone the server
  has no admin and nobody is banned: it makes a new admin code, as on
  its first start (see [Admins](hosting.md#admins)).

## 0.7.2

Apps and servers from 0.6.0 on still work together. Admins need both the
server and the app at 0.7.2: an older app shows nothing of them, and an
older server has none.

### For everybody

- **Admins.** A server can have admins, marked with a small shield beside
  their name in the list of rooms. An admin can put somebody out of the
  room they are in ("Put out of the room" in the menu on their name; they
  may come back), ban them from the server (their app is turned away,
  under any name, until an admin lets it in again), change or delete
  anybody's message in the chat, and make others admins. "Members" in
  the server's menu shows everybody who has a name on the server, with
  the buttons for all of that.
- Somebody put out of a room is told by whom, under the list of rooms;
  somebody banned sees it as the reason the server is not connected.

### For whoever runs a server

- **The first admin** is made with a code. A server without an admin
  writes one to its log when it starts and to `admin-code.txt` next to
  `server.toml`. Whoever enters it under "Become admin" in the server's
  menu in the app is an admin from then on; the code is good once and
  the file is removed. Should the last admin stop being one, the server
  makes a new code.
- Who is an admin and who is banned is kept in `names.toml`, on the
  name it concerns (`admin = true`, `banned = "…"`), and can be changed
  there by hand while the server is stopped.

## 0.7.1

Apps and servers from 0.6.0 on still work together; nothing changed
between them.

### For everybody

- **Invitation codes.** "Invite people" in a server's menu (right-click
  it in the column on the left, or the three dots beside its name) shows
  one code to copy and send to a friend. Pasted as the address under
  "Add a server", it fills in the address, the port, the password and
  the fingerprint of the server's key, so only the name to go by is left
  to choose. The code holds the password: whoever has it can get in. It
  leads to the address you use yourself, so it only helps a friend who
  can reach that address too.
- **Mentions.** Type `@` in the chat and the names of the people on the
  server are offered: the arrow keys choose, Enter or Tab takes one,
  Escape closes the list. A mention is marked in the message, and a
  message that mentions you stands out. The names offered are those of
  the people in a room and of whoever wrote in the chat lately, and a
  name is offered while the `@` is the last thing on the line.
- **A menu for each person in a room.** Click somebody in the list of
  rooms, with either mouse button: "Mention" writes their name into the
  chat, and for somebody in the room with you "Mute for me" silences
  them for you alone, with the volume slider below it. The slider used
  to stand under each name; a small mark beside the name now says whom
  you have muted.
- Fixed: after joining a room, a message in the chat in front of you
  could still make the sound for new messages.

## 0.7.0

Apps and servers from 0.6.0 on still work together for rooms, voice and
sharing. The chat needs both the server and the app at 0.7.0: an app
shows no chat for an older server, and an older app does not see the
chat at all.

### For everybody

- **Text chat.** Every server has a chat for everybody on it, in a room
  or not, which the server keeps: it is still there tomorrow, and you
  can scroll back through it. It is in the middle of the window, and
  beside a share while you watch one, where the button in the top bar
  hides and shows it.
- **Each room has a chat of its own** for the people in it, as a second
  tab while you are in the room. Nothing of it is kept: it is gone once
  everybody has left. The lobby has none, as it is the server's main
  room: its chat is the server's.
- **A server's chat can be pinned** with the pin at the end of the tabs.
  Its tab then stays while you look at another server, so you can read
  and write there without switching. Press the pin again to let it go.
  Tabs that do not fit on one line go on to the next.
- Enter sends and Shift+Enter starts a new line. A dot on a tab, and on
  a server in the column on the left, says there is something new; it
  goes once you have seen the newest message.
- **Links** starting with `http://` or `https://` can be clicked and
  open in your browser.
- **Your own messages can be changed and deleted**: hold the mouse over
  one for the buttons. Changing happens in place (Enter saves, Escape
  gives up), and deleting asks first.
- **The arrow keys go through the messages** while the box to write in
  is empty: up from the newest. At a message of yours, E changes it and
  Delete asks about taking it back; Escape, or writing anything, is back
  to writing.
- **A short sound** says somebody wrote while the app is not in front or
  in a chat you are not looking at. It can be turned off in Settings,
  under Chat.
- A message the server will not take, for being sent too fast for
  instance, stays in the box to be sent again.
- With the chat in the middle, the bar above it is only there while a
  share is on screen. A share is opened from the list of rooms, with
  Watch next to whoever shares, as before.
- Scroll bars are thin and dark, like the rest of the window.

### For whoever runs a server

- The server keeps its chat in `chat.db` in its folder. Deleting the
  file while the server is stopped empties the chat; see
  [Chat](hosting.md#chat).

## 0.6.5

Apps and servers from 0.6.0 on work together either way.

### For everybody

- **Hopping quickly between rooms no longer gets stuck at "Joining…".**
  Picking another room while the one before was still being joined
  could leave the app waiting for good, until it was started again. A
  room is now joined once the connection to the one before is closed,
  which takes a moment longer.
- **A share stays up when its sharer changes what they share.** If the
  new picture was up before the old one came down, everybody watching
  was put back to watching nothing.
- **A share that cannot go on says so.** When the picture changed size
  and no encoder could be started for the new one, or the graphics card
  stopped handing over pictures, viewers were left looking at the last
  picture with nobody told. The share now starts a new encoder, and
  ends with the reason if that does not work within a few seconds.
- **A share that ended while the app was minimised** no longer shows
  its last picture when the window comes back.
- **Escape works again after the settings are closed in the middle of
  choosing a key.** Closing them with the mouse while they waited for a
  key left Escape closing nothing until the app was started again.
- The sensitivity slider's far end is -1 dB. At 0 it quietly went back
  to the default.
- Moving to a room on another server closes the connection used for
  the first one's room, and a media server that cannot be reached
  leaves you in no room, not half in the one before.

### For whoever runs a server

- **A connection that asks for nothing is let go after ten seconds.**
  One that connected and then stayed silent kept its place for as long
  as it liked, and sixteen addresses doing so could fill every place
  without knowing the password. Apps are not affected: they ask at
  once, and a connection in use is never under the limit.

## 0.6.4

Apps and servers from 0.6.0 on work together either way. Update the
server as well: some of what is below only holds once it is.

### For everybody

- **Nobody can put a camera picture over a share you are watching.**
  Somebody with the password and a changed app could send a video of
  their own into a room, and it replaced the share on everybody's
  screen. The app now takes only voices and the share of the person
  being watched, and an updated server lets nothing else be sent.
- **A pass that comes late no longer puts you in a room you left.** The
  server can take a few seconds to answer; an answer that arrived after
  Leave, or after another room was picked, was acted on all the same.
  Clicking two rooms quickly now goes straight to the second, and
  clicking one twice no longer leaves and joins it again.
- **Muting or deafening in the moment the room lets you in** is how you
  enter it, every time. About one time in four the room was entered
  talking and muted only then.
- **A run of the app no longer empties an earlier run's log.** Log files
  were named by a number Windows hands out again, so a later run could
  write over an earlier one, here and among the files sent to a server.
  They are now named by when the run started.
- A server on port 443 that names itself without a port is understood.
- The media library the app is built on, LiveKit's, is updated to
  0.10.1, and the encryption library for its latest security fixes.

### For whoever runs a server

- **A name is only moved over to a new secret once its app is let in**,
  and `names.toml` says what it was moved from and when. A second app
  that comes with the same old secret is turned away, and the log warns
  with its fingerprint; see [Names](hosting.md#names) for what to do
  then.
- **The server always runs the media server itself.** `LIVEKIT_URL`,
  `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` and `MEDIA_URL` are no longer
  read. Whoever still ran LiveKit apart, as before 0.3.0, has to let the
  server run it; nothing changes for anybody else.
- **More limits against wearing the server down**: it holds 256
  connections at once from everybody, a connection may ask for ten rooms
  in a row and then one a second, and a message passed on to the media
  server may be 1 MiB at most.
- A new server's `server.toml`, which holds the password, is written so
  that only its owner can read it (Linux and macOS). A file that is
  there already keeps its permissions; `chmod 600 server.toml` does the
  same for it.

- **A server for Linux to download.** The release has
  `vadio-server-0.6.4-linux-x64`, and `-linux-arm64` for ARM
  machines such as a Raspberry Pi, each one program with the media
  server packed in, as on Windows. They run on any Linux, whatever the
  distribution; nothing has to be built any more. The ARM one has not
  been tried on a real ARM machine yet.
- **Running it as a service.** With `vadio-server.service`, also on
  the release, the server starts with the machine and keeps running, as
  a user of its own. The [hosting guide](hosting.md#on-linux-as-a-service)
  walks through installing, opening the firewall, updating, backing up
  and removing it.
- The server's log no longer has colour codes in it when it goes to a
  file or the system's journal.

## 0.6.3

Apps and servers from 0.6.0 on work together either way. Update the
server as well: some of what is below only holds once it is.

### For everybody

- **Your name is safe from servers that were shown your secret.** Apps
  up to 0.5.0 showed every server the same secret. 0.6.0 stopped that,
  but kept the secret, so a server that had been shown it could still
  pass for you on other servers. The app now makes a new secret, once,
  and moves your name on each server over to it by itself the next time
  it connects there; nothing to do. Nor does what a server knew you by
  go to a server at another address any more, as after editing one.
- **A mistyped password says so.** After a few wrong passwords in a row
  the app used to say that the server did not answer, and kept trying
  with the same password. Now it is told that the password is wrong,
  every time (once the server is updated).
- **Nobody can pass for you with a name that only looks like yours.** A
  name with a character in it that shows nothing, such as a space of no
  width or writing turned around, or with two spaces in a row, is turned
  away, and so is a room name like that (once the server is updated).
  Names in any writing, and with emoji, are fine.
- **Sending the log files asks first.** Settings shows which files would
  go to whoever runs the server, how large and how old they are, and
  what they hold, and sends them only when you press Send. The titles of
  windows you share are no longer written into the log.
- **Settings that cannot be read no longer cost you your names.** The app
  used to start afresh with a new identity on its own. Now it says that
  the settings could not be read and where the file is kept, and starts
  afresh only when you press Start afresh. When it goes on with the copy
  from the save before, it says so, as your last change may be missing.
  No file that cannot be read is written over any more.
- **Leaving, or picking another room, while "Connecting…" works at
  once**, and muting or deafening meanwhile is how you enter the room:
  the microphone no longer comes on for a moment first.
- **A share whose video encoder stops working**, as when the graphics
  driver restarts, gets a new encoder by itself, or ends and says why,
  instead of showing viewers its last picture until it is stopped by
  hand.
- The encryption library is updated for its latest security fixes.

### For whoever runs a server

- A wrong password is answered at once. The connection it came over is
  held for the growing wait instead, so guessing gets as far as before.
- The log files people send may take 500 MB in all, besides 50 MB for
  each person, and one address may bring 20 installs the server has not
  seen before in an hour. Installs it knows always get in.
- Names and room names with a character that cannot be seen, or with
  spaces other than single, ordinary ones, are turned away.

## 0.6.2

Apps and servers from 0.6.0 on work together either way.

### For everybody

- A crash leaves a trace in the app's log: a panic is written there
  with the thread it was on and the way to it, and the log says when a
  share ends because its window or monitor is gone, when a hardware
  encoder is shut down for not finishing, and when the app starts and
  finishes leaving a room. Settings opens the log folder.
- A share of a window that is closed ends on its own. Windows does not
  always say that a window has gone (the Windows 11 Notepad is one that
  it keeps quiet about), and the share then kept showing its last
  picture until it was stopped by hand.
- The log files can be sent to the server with one click, from
  Settings, for whoever runs it to look at; see "Logs people send" in
  the hosting guide for where they land and the limits. The server has
  to be this version or later to take them.

## 0.6.1

Apps and servers of 0.6.0 and 0.6.1 work together either way.

### For everybody

- Stopping a share, or choosing the strongest noise suppression, no
  longer makes the app deaf to everything else for a moment: the work of
  taking the share apart, and the loading of the noise filter, now happen
  off to the side.
- The app's and the engine's largest parts were split into smaller ones,
  with nothing changed in what they do.

## 0.6.0

**Update the server first, then the apps.** An updated app proves its name
to a server in a new way (below); a server that has not been updated turns
it away for a name it has on record. Apps that have not been updated still
get into an updated server.

### For everybody

- **The app no longer dies when a share with sound ends while the
  microphone is open**, on stopping the share or on leaving. The fault
  was in the media library the app is built on and is fixed in the build
  it now uses.
- **What proves your name to a server is of no use elsewhere.** The app
  used to show every server the same secret; a server's operator could
  have used it to pass for you on other servers. Now each server is shown
  a proof made for that server alone, and no server learns the secret.
  The app sends the secret once more to the servers it knew before, so
  that they can move your name over; nothing to do.
- The app's settings are never lost to a half-written file: every save
  replaces the file whole and keeps the one before, and a file that
  cannot be read is set aside instead of being written over.
- Typing `wss://` or `https://` in front of a server's address no longer
  throws the port field away.
- Leaving a room in the moment it was still being joined no longer lands
  you in it anyway, with nothing on screen to leave by.
- A media server that runs somewhere other than behind the server's own
  port is reached where the server says, instead of through the server.
- Two windows of the app on one PC each keep their own settings while
  they run; the last to save wins.

### For whoever runs a server

- `names.toml` records a fingerprint of each install's proof instead of
  its secret; existing lines move over by themselves the first time the
  install connects with an updated app.
- If the server's key is ever made anew, every proof changes: delete
  `names.toml` then, so that people can take their names again.
- Guessing the password gets nowhere: every wrong password from an
  address makes the next answer to it slower, up to half a minute, an
  address may hold sixteen connections at once and no more, and an app
  may not send the server more than a few kilobytes in one message.

## 0.5.0

**Everybody has to update at once.** Apps and servers from before 0.5.0
cannot talk to those from 0.5.0 on: the connection is encrypted now, and
the server turns away apps that cannot say whose name they ask for. An old
app shows the server as unreachable, "answers, but not encrypted"; a new
app facing an old server says the same. Update the server first, then the
apps.

### For everybody

- **The connection to the server is encrypted.** The password, the passes
  to the rooms and the media server's signalling no longer travel in the
  clear. Voices and video always were encrypted.
- **Your name is yours.** The first app install to connect under a name
  keeps it; nobody else can take it, pretend to be you or push you out of
  a room by picking your name. One name per install: connecting under a
  new one gives the old one up. Reinstalling the app, or losing its
  settings, means asking whoever runs the server to free your name.
- **The app checks that the server is the one it was.** It remembers the
  fingerprint of the server's key the first time it connects. If the key
  changes, the app says so and shows the new fingerprint; compare it with
  whoever runs the server and put it in under Edit server, Advanced
  settings, or clear it there to take the new key. The fingerprint can
  also be typed in when adding a server, from the invitation.
- Addresses in IPv6 form are understood, with or without a port.
- Muting, leaving and the voice gate no longer wait while a share starts
  on a window that shows nothing yet.
- A share's bitrate is only held back by people who are actually watching
  it.
- A join request lost while the connection to the server breaks is
  reported at once instead of waiting forever.
- The viewers of your own share are listed correctly while another
  server's rooms are on screen.
- The sensitivity slider saves its setting when let go instead of on every
  move.

### For whoever runs a server

- The first start writes `tls-cert.pem` and `tls-key.pem` next to
  `server.toml` and prints the key's fingerprint under the password. Give
  it out with the invitation if you like; left out, apps take it on first
  contact. Keep `tls-key.pem` to yourself. A certificate of your own goes
  in `tls_certificate` and `tls_key` in `server.toml`.
- `names.toml`, next to `server.toml`, says which install owns which
  name. Delete a line to free a name; the change applies at the next
  start.
- The media server is asked about a room's people only when something
  about the room changed, and a room no longer blinks out of the list
  when one request fails.
- A new server's password is made from the system's randomness.
- See `docs/hosting.md` for the details.

## 0.4.0 and earlier

Not written up. The commit messages tell the story.
