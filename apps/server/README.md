# Phone Arena Server (`apps/server`)

Authoritative HTTPS + WSS server on port `8443`.

## Local HTTPS Setup (`mkcert`)

Phones require HTTPS (`DeviceMotionEvent` / `DeviceOrientationEvent` and `wss://`).

1. Install [mkcert](https://github.com/FiloSottile/mkcert) (e.g. `winget install FiloSottile.mkcert` on Windows or `brew install mkcert` on macOS).
2. Install the local CA and generate certificates for `localhost` and your PC's LAN IP (never commit `certs/`):

```powershell
mkdir certs
mkcert -install
mkcert -cert-file certs/localhost.pem -key-file certs/localhost-key.pem localhost 127.0.0.1 <YOUR-LAN-IP>
```

3. Start the server:

```powershell
npm run build
npm start --workspace=@phone-arena/server
```

## Tunnel Option (`ngrok`)

If testing over cellular or when local CA installation on a phone isn't convenient:

```powershell
ngrok http https://localhost:8443
```

Open the `https://<id>.ngrok-free.app` URL on the PC screen; the QR code will automatically point phones to `https://<id>.ngrok-free.app/controller?room=<CODE>`.
