# Local model profiles

In the Agent header, click the model name to open **Model profiles**. **New profile**
adds a separate connection; **Save profile** makes it active. If two profiles use
the same endpoint or model ID they can still have different names and API keys.
Use the small active-model picker in the header to switch without reopening settings.

Leaving the password box empty keeps the existing key. Closing Tersivo, updating
normally, switching profiles, or saving a game does not remove it. Only the password
being entered passes from the password field into the native process. The editor
doesn't return a saved key to the renderer or include it in chat history, project
files, game exports, MCP responses, or its profile preferences. When you send a
request, the native process authenticates directly to the configured endpoint.
Changing the endpoint does not forward the old endpoint's credential. **Forget key**
removes the active endpoint's credential; **Delete profile** asks for confirmation
and removes all credentials owned by that profile. An OS account reset or manually
clearing the system keychain can of course remove credentials outside Tersivo.

Windows uses the signed-in user's Credential Manager (local-machine persistence,
not session persistence). Linux requires an unlocked Secret Service keyring and
`secret-tool` (usually `libsecret-tools`). A missing or locked keyring has no
plaintext fallback; a keyless local server still works. Existing URL-based keys
from 0.0.9 remain available in the migrated profile that owns that endpoint.

Select up to three advisor profiles under **Team members**, then turn **Team** on
in the header. Each provider may bill for its own requests. The lead and advisor
IDs are stored on this device only. Switching to a model not already in the team
disables team mode rather than silently enrolling a different provider.
