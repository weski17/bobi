# Running the demo on a server (step by step)

Goal: colleagues open **one link in the browser**, sign in and try Bobi – without installing or
configuring anything. The model is inside the image. The procedure is the same for Windows, macOS and Linux,
because only the browser is needed.

What is described here matches `compose.demo.yaml` and `.github/workflows/deploy.yml`. The Caddy and
firewall steps (sections 6 and 7) have **not been tested on a real server** in this repository – check them the first time.

## 1. What you need

| What | Guideline |
|---|---|
| Linux server (Ubuntu 24.04 or similar), its own IP, SSH access | 4 CPU cores, 8 GB RAM, 20 GB of space – about 15–30 € per month |
| Domain or subdomain, e.g. `demo.example.com`, pointing to the server IP | for HTTPS |
| GitHub access to this repository (change settings) | for the automatic rollout |

Without a GPU the model takes seconds to minutes per answer; in practice it serves one person at a time well.
Many simultaneous guests need a larger server or one with a GPU – that has not been tested.

## 2. Prepare the server (once, as root or with sudo)

```bash
# Docker with the Compose plugin (official instructions: docs.docker.com/engine/install/ubuntu)
sudo apt-get update && sudo apt-get install -y ca-certificates curl
curl -fsSL https://get.docker.com | sudo sh

# A separate user just for the rollout. It may operate Docker, nothing else.
sudo adduser --disabled-password --gecos "" deploy
sudo usermod -aG docker deploy
```

Note: whoever is in the `docker` group effectively has root rights on the server. So use the server only for the demo.

## 3. SSH key for the rollout

On your machine (not on the server):

```bash
ssh-keygen -t ed25519 -f deploy_key -N "" -C "bobi-deploy"
ssh-copy-id -i deploy_key.pub deploy@<server>        # or add the content to ~deploy/.ssh/authorized_keys
ssh-keyscan -t ed25519 <server> > known_hosts        # the server's fingerprint; check it once against the real one
```

## 4. Store the password on the server

The password is **only** on the server, never in GitHub or the repository:

```bash
ssh deploy@<server>
mkdir -p ~/bobi-demo && cd ~/bobi-demo
umask 077
printf 'DEMO_PASSWORD=%s\n' "$(openssl rand -base64 18)" > .env      # at least 12 characters
cat .env                                                             # write it down – you give it to the guests (user: demo)
```

If `DEMO_BIND` stays unset, the demo listens only on `127.0.0.1` (correct when Caddy is in front of it, section 6).

## 5. Set up GitHub

Repository → Settings → Secrets and variables → Actions:

| Type | Name | Value |
|---|---|---|
| Variable | `DEPLOY_HOST` | server name or IP |
| Variable | `DEPLOY_USER` | `deploy` |
| Secret | `DEPLOY_SSH_KEY` | content of the file `deploy_key` (private key) |
| Secret | `DEPLOY_KNOWN_HOSTS` | content of the file `known_hosts` |

Afterwards delete the local files `deploy_key` and `known_hosts` or store them securely.

Rollout: on every merge to `main`, GitHub builds and tests the image and then rolls it out automatically. The first time by
hand: Actions → **deploy** → *Run workflow*. The run copies `compose.demo.yaml`, signs the server in to ghcr.io for this
run, downloads the image (several GB, takes a while the first time), starts it and waits until it reports “healthy”.

## 6. HTTPS with Caddy (password and input must not cross the network unencrypted)

On the server (as a sudo user), install following the instructions at caddyserver.com, then `/etc/caddy/Caddyfile`:

```
demo.example.com {
	reverse_proxy 127.0.0.1:7681
}
```

```bash
sudo systemctl reload caddy
```

The web chat (port 7682) gets its own address, e.g. `chat.example.com` – also point it at the server IP:

```
chat.example.com {
	reverse_proxy 127.0.0.1:7682
}
```

Caddy obtains the certificate itself (Let's Encrypt) and passes WebSockets through automatically. The web terminal checks that
the request comes from the same address (`ttyd -O`); Caddy passes the Host header on unchanged, so this works.

## 7. Firewall

Only SSH and HTTPS to the outside. The demo ports 7681 and 7682 stay closed (the demo only listens locally anyway):

```bash
sudo ufw allow OpenSSH && sudo ufw allow 80,443/tcp && sudo ufw enable
```

Caution: Docker bypasses `ufw` for published ports. That is why `compose.demo.yaml` binds to `127.0.0.1` – leave
out `DEMO_BIND=0.0.0.0` as long as Caddy is in front of it.

## 8. Check

1. Open `https://demo.example.com` → sign-in window; user `demo`, password from `.env`.
2. The menu appears → “Bobi starten” (start Bobi; the terminal menu is in German). The first model answer takes a moment (the model is being loaded).
   The web chat at `https://chat.example.com` (same sign-in) shows the modes at the top and accepts questions.
3. On the server: `docker compose -f ~/bobi-demo/compose.demo.yaml ps` shows `healthy`.

## 9. Operations

```bash
cd ~/bobi-demo
docker compose -f compose.demo.yaml logs --tail 100       # log
docker compose -f compose.demo.yaml restart                # restart
docker compose -f compose.demo.yaml down -v                # stop and delete the guest data (volumes)
```

- **Change the password:** edit `.env`, then `docker compose -f compose.demo.yaml up -d`.
- **Roll back:** Actions → deploy is only for `latest`/the state of `main`. For an older state, set
  `BOBI_DEMO_IMAGE=ghcr.io/<owner>/bobi-demo:sha-<commit>` on the server before `docker compose up -d` (the `sha-…` tags are kept).
- **Guests see only a sample project** in a container without internet; their data is in Docker volumes and stays
  until `down -v`. There is one shared password, no individual accounts – change it when someone leaves the demo.

## 10. When something does not work

| Symptom | Cause / solution |
|---|---|
| The deploy run shows “Deploy skipped” | One of the four settings from section 5 is missing. |
| `Missing …/.env` | Section 4 not done or wrong directory (`DEPLOY_PATH`). |
| `Host key verification failed` | `DEPLOY_KNOWN_HOSTS` does not match the server (e.g. a new server). Generate it again with `ssh-keyscan`. |
| Pull fails with “denied” | The image is private; the run signs in with the GitHub token. Check that the package is linked to the repository and that Actions has access. |
| Container does not become “healthy” | `logs --tail 100`. Usually too little RAM (at least 8 GB) or too few cores. |
| The sign-in window keeps coming back | Wrong password, or `.env` changed after the start without `up -d`. |
| Terminal stays empty / “origin” error | The reverse proxy changes the Host header. With Caddy keep the default. |
| Web IDE empty | The web IDE is experimental and not in the image by default (ADR-0021). Use the web chat (port 7682). |
| Web chat shows “Login required” or nothing | The same credentials as for the terminal (user `demo`). Open the address with `https://` and without credentials in the URL. |

## Without a server: demo on your own Mac with a tunnel (free, for a few testers)

If you do not want to rent a server: the demo runs on your machine, a **tunnel** makes the web chat reachable for the
testers. Suitable for **a few testers at agreed times**. Your machine must be on and awake while they test,
and the answers are as slow as on a server without a GPU (1 to 3 minutes per answer, one request
at a time). Steps 1 to 4 were tried on a Mac with an Apple processor (10 cores, 16 GB, Colima with 6 cores
and 10 GB): build (around 20 to 30 minutes, mainly downloading Ollama and the model), start, password protection
(401 without and with a wrong password), page, blocked calls (404) and a real model answer (task 1 of the
tester guide: 85 seconds). The **tunnel (step 5) has not been tested in this repository** – check it yourself the
first time.

**What you need:** Docker (Docker Desktop or Colima, with at least 10 GB for the Docker VM), 16 GB RAM in the machine,
about 20 GB of free space.

**1. Create a password** (once; the file is outside the repository and only you can read it):

```bash
umask 077
printf 'DEMO_PASSWORD=%s\nBOBI_DEMO_IMAGE=bobi-demo:local\n' "$(openssl rand -base64 18)" > ~/.bobi-demo.env
```

**2. Build the image** (in the repository folder; once, takes a while and downloads the model, about 2.5 GB):

```bash
git submodule update --init --depth 1
docker compose --env-file ~/.bobi-demo.env -f compose.demo.yaml build demo
```

Instead of building you can also pull the prebuilt image (`ghcr.io/weski17/bobi-demo`); it is private, so for
`docker login ghcr.io` you need a token with read permission for packages. The published `latest` is not always the
newest state, though: check whether the web chat (port 7682) is in it.

**3. Start** (reachable only on your machine, `127.0.0.1`):

```bash
docker compose --env-file ~/.bobi-demo.env -f compose.demo.yaml up -d
```

**4. Check locally** before you release anything:

```bash
# without a password it must be rejected (401); the first answer only comes once the model is loaded
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:7682/
```

Then open `http://127.0.0.1:7682` in the browser (user `demo`, password from `~/.bobi-demo.env`) and work through the
[test tasks](demos/tester-guide.md) yourself.

**5. Tunnel** – release only the **web chat (port 7682)**, **not** the web terminal (port 7681): the terminal gives
a shell in the container and does not belong on the internet. With Cloudflare Tunnel (`brew install cloudflared`) it works without
your own domain:

```bash
cloudflared tunnel --url http://127.0.0.1:7682
```

The program prints an address such as `https://<random-name>.trycloudflare.com`. Send this address (HTTPS) plus the password
to the testers. It changes on every start. While the tunnel is running, your chat is reachable on the internet,
protected only by the password (and the gate's precautions: only the chat calls, origin check, strict
security headers).

**6. Keep the machine awake** (in a separate terminal, as long as testing goes on):

```bash
caffeinate -dims
```

**7. Switch everything off afterwards:**

```bash
# tunnel: press Ctrl-C in its terminal
docker compose --env-file ~/.bobi-demo.env -f compose.demo.yaml down
```

Generate a **new password** for the next test session (step 1, delete the file first). If you want to get rid of the testers' chats and
changes: `docker compose … down -v`.

**Security:** the testers are **not separated from each other**. Whoever has the password sees the sessions and
working folders of the others and can run commands in the container (see `SECURITY.md`). Invite only people who
trust each other, and use **no real code and no real credentials** in the demo. On start the
demo removes global rules, modes, skills, commands and trust decisions from its volume. Afterwards switch off the
tunnel (step 7).

**Limits:** more than two or three testers at the same time are too many (one request at a time). All testers share one
working folder. If your machine goes to sleep or the connection drops, the testers are disconnected. There is no
availability commitment. For permanent operation, follow the steps above with a server.

## Inviting testers

Once the demo is running: send the guests the address (web chat, port 7682 or `https://chat.example.com`) and the password individually, not in the team chat. Add the [tester guide](demos/tester-guide.md) and the [feedback form](demos/tester-feedback.md). All guests share one working folder; agree on times.
