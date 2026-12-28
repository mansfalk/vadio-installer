# vadio

Voice rooms, screen sharing and chat for a group of friends, on a server
one of you runs. The app is for Windows, and there is
[a page for browsers](https://mansfalk.github.io/vadio-installer/); the
server runs on Windows and Linux.

Everything to download is on the
[latest release](https://github.com/mansfalk/vadio-installer/releases/latest).

- [Installing the app](#installing-the-app)
- [In a browser](#in-a-browser)
- [Hosting a server](#hosting-a-server)

## Installing the app

For Windows 10 and 11 (64-bit).

1. Download
   [`vadio-win-Setup.exe`](https://github.com/mansfalk/vadio-installer/releases/latest/download/vadio-win-Setup.exe)
   and run it. It installs for you alone, without asking for
   administrator rights, and starts the app.

   Windows may say "Windows protected your PC", because the installer
   carries no signature from a certificate authority. Press **More
   info**, then **Run anyway**.

2. In the app, press **+** in the column on the left ("Add a server").

   If you were sent an **invitation**, a link or a code that starts with
   `vadio-invite1.`, paste it as the address: it fills in everything but
   your name. Apps up to 0.11.0 only take the code, which is what comes
   after the `#` in the link. Once the app has been started, the link can
   also open it: choose **Open in the app** on the page it leads to.

   Otherwise fill in what whoever runs the server gave you:

   - **Address** and **port** (the port is 7879 unless they say otherwise);
   - **Password**;
   - **Your name there**: what the others will see you as;
   - under Advanced settings, the server's **fingerprint**, if you were
     given one. Left empty, the app takes the server's key the first time
     it connects and holds the server to it from then on.

3. Click a room to join it. The server's chat is in the middle of the
   window, for everybody on the server, in a room or not. The app can be
   connected to several servers at once.

The colours can be changed under "Look" in the settings (the cog at the
bottom left).

The app updates itself: when a new version is out it is fetched in the
background, and the app says so and offers to restart into it.

Your name on a server belongs to this install of the app. To use it on
another PC or in a browser too, choose **Link another device** in the
server's menu (the three dots beside its name) and paste the code it shows
on the other one, where you would add a server. The code works once, for
ten minutes. After reinstalling with no other device linked, ask whoever
runs the server to free the name before you can use it again.

## In a browser

Nothing to install: open the invitation link you were sent and choose
your name. On Windows the page first asks whether to go on in the browser
or with the app, which it can open or download. With an invitation code
instead of a link, open <https://mansfalk.github.io/vadio-installer/> and
paste it there. If you use the app already, paste a code from **Link
another device** instead, and you go by the same name. There are rooms with voice, screen sharing and the
server's chat, much as in the app.

- The server has to be at version 0.9.0 or later, and so does the app the
  invitation was made with.
- **To share a screen with its sound, use Chrome or Edge**, and turn on
  the switch for sound in the browser's own dialog. Firefox and Safari
  cannot share sound, but they play what others share.
- Firefox reaches a server by a name such as `friends.example.org` only
  if the name is known on the public internet. The page then looks it up
  with Cloudflare's name service. Names inside a Tailscale network work in
  other browsers.
- Push-to-talk only works while the page is in front. The app hears the
  key whichever program you are in.
- Safari and phones may not let a page choose the speakers. Everything is
  then played on those the system uses.
- Only in the app: sharing only a part of a screen.

## Hosting a server

One program, with nothing else to install. It needs a machine the others
can reach: your own PC, a machine at home that is always on (a Raspberry
Pi will do), or a rented server.

The steps below are the short version. [hosting.md](hosting.md) has the
whole guide: every setting, running it as a service that starts with the
machine, Docker, backing up, updating and what to do when something does
not work.

### 1. Get the program

From the [latest release](https://github.com/mansfalk/vadio-installer/releases/latest):

| Machine | File |
| --- | --- |
| Windows | `vadio-server-<version>-windows-x64.exe` |
| Linux, most PCs and rented servers (`uname -m` says `x86_64`) | `vadio-server-<version>-linux-x64` |
| Linux on ARM, such as a Raspberry Pi 4 or 5 with a 64-bit system (`aarch64`) | `vadio-server-<version>-linux-arm64` |

The Linux programs run on any distribution. The ARM one has not been
tried on a real ARM machine yet.

### 2. Start it

Put it in a folder of its own; its settings are kept next to it.

- **Windows**: double-click it. If Windows asks whether to let it through
  the firewall, allow it.
- **Linux**:

  ```sh
  mkdir vadio-server
  cd vadio-server
  curl -fL -o vadio-server <the link to the file, copied from the release page>
  chmod +x vadio-server
  ./vadio-server
  ```

The first start writes `server.toml` with a made-up password and prints
what people need to connect:

```text
What people type in the app:
  Address:     (set public_address in server.toml to see it here)
  Port:        7879
  Password:    k7hm2qx9vtrb
  Fingerprint: 3F0A 91C2 ...
```

To try it, add `127.0.0.1` with that password in the app on the same
machine.

### 3. Let others in

Out of the box only the machine itself can connect.

1. Open `server.toml`, next to the program, and set:

   ```toml
   name = "The friends"
   open_to = "everyone"
   public_address = "203.0.113.7"
   ```

   `public_address` is the address the others will type: your public
   address (sites like whatismyip.com show it), a domain name that points
   at it, or a VPN address such as one from [Tailscale](https://tailscale.com).
   Then stop the server (Ctrl+C, or close its window) and start it again.

2. Open port **7879 for both TCP and UDP**. TCP is for the app, UDP for
   voices and video; with only TCP open people can join but hear nobody.

   - At home: pass the port on to the machine in your router ("port
     forwarding"), for TCP and UDP.
   - On a rented server: open it in the provider's firewall, and in the
     machine's own if it has one turned on:

     ```sh
     sudo ufw allow 7879/tcp
     sudo ufw allow 7879/udp
     ```

   - With Tailscale: nothing to open. Everybody installs Tailscale and
     joins the same network, and nobody else can reach the server at all.
     This is the simplest and safest way for a group of friends.

3. Add the server in your own app, then choose **Invite people** in the
   server's menu (the three dots beside its name) and send the link it
   shows to the others. It holds the address, the port, the password and
   the fingerprint, so whoever has it can get in: send it in private. It
   opens the page [for browsers](#in-a-browser), which also offers the
   app. For the app you can also give them those four by hand.

4. Make yourself the server's admin. A server without one prints a code
   when it starts and keeps it in `admin-code.txt` next to `server.toml`.
   Choose **Become admin** in the server's menu in the app and enter it.
   An admin can put people out of a room, ban them, delete messages and
   make others admins.

### 4. Keep it running (Linux)

Started in a terminal, the server stops when you log out. To have it
start with the machine and keep running, install it as a service. The
release has the file for it, `vadio-server.service`:

```sh
curl -fL -o vadio-server.service <the link to vadio-server.service>
sudo useradd --system --home-dir /var/lib/vadio-server --shell /usr/sbin/nologin vadio
sudo install -m 755 vadio-server /usr/local/bin/vadio-server
sudo install -m 644 vadio-server.service /etc/systemd/system/vadio-server.service
sudo systemctl daemon-reload
sudo systemctl enable --now vadio-server
```

The service keeps its own settings in `/var/lib/vadio-server`, apart
from the folder you tried the program in, so it starts with a new
password. Read it, set the server up, and start it again:

```sh
sudo journalctl -u vadio-server
sudoedit /var/lib/vadio-server/server.toml
sudo systemctl restart vadio-server
```

### Updating a server

Download the new program, put it in place of the old one and start it
again; the settings stay. After an update from before 0.9.0, people who
want to use a browser need a new invitation. The notes on each release say what changed for
whoever runs a server, and whether the server has to be updated before
the apps.

### Good to know

- Keep `tls-key.pem`, `browser-key.pem` and `media-key.toml`, next to
  `server.toml`, to yourself, and back the folder up: with a new
  `tls-key.pem` everybody has to accept the server anew and take their
  names again, and with a new `browser-key.pem` the same goes for
  everybody who uses a browser, who also need a new invitation.
- The password is kept as plain text in `server.toml` and in the app's
  settings. Do not reuse one that matters elsewhere.
- The server listens on IPv4 only.
