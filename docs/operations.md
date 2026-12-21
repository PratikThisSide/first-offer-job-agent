# Operations

## Setup

Run `./setup.ps1` on Windows with Docker Desktop and Node.js 24 installed. Open the local dashboard at port 4317. Keep the generated vault secrets private.

## Backup and recovery

Run `./backup.ps1` to create an encrypted snapshot. Keep the backup key in a secure separate location. Run `./recover.ps1 -Backup filename.enc` to restore into a separate database for inspection. The active database is preserved.

## Gmail

Create a Google OAuth web client with the Gmail API enabled and redirect URI `http://127.0.0.1:4317/oauth/google`. Connect accounts through Inbox. Subscribe to job alerts on the selected boards and enable alert discovery in Sources.

## Testing

Run `./test.ps1` after building the containers. Tests use local forms and mock mail transports. Live channels remain locked on startup.

## Security

Never commit vault contents, environment secrets, database dumps or personal résumés. Restrict local access to the Windows account running the service. The dashboard binds to the loopback interface. Use supported forms only and review previews before enabling delivery.
